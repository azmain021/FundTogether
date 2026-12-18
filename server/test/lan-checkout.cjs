// Regression test for virtual purchases from a non-secure HTTP LAN origin.
// The API uses a disposable local database and never reads or writes Atlas.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { getConnectionToken } = require('@nestjs/mongoose');
const { AppModule } = require('../dist/app.module');
const { ApiExceptionFilter } = require('../dist/common/api-exception.filter');
const { seedDatabase } = require('../dist/database/seed');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(fn, label) {
  for (let i = 0; i < 100; i++) {
    try { const value = await fn(); if (value) return value; } catch { /* wait for browser */ }
    await delay(200);
  }
  throw Error(`Timed out: ${label}`);
}

async function main() {
  const host = process.env.FT_LAN_HOST;
  assert(/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host ?? ''), 'Supply a local HTTP LAN address in FT_LAN_HOST');
  const origin = `http://${host}:5174`;
  const database = `fundtogether_lan_${randomUUID().replaceAll('-', '')}`;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2';
  process.env.MONGODB_DATABASE = database;
  process.env.FRONTEND_ORIGIN = origin;
  process.env.SEED_DEMO_PASSWORD = 'Synthetic-LAN-Investor-2026';
  process.env.SEED_ADMIN_PASSWORD = 'Synthetic-LAN-Admin-2026';
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fundtogether-lan-test-'));
  const app = await NestFactory.create(AppModule, { logger: false });
  let frontend, chrome;
  try {
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.enableCors({ origin, credentials: true });
    await app.listen(3001, '127.0.0.1');
    const db = app.get(getConnectionToken());
    assert.equal(db.name, database);
    await Promise.all(Object.values(db.models).map(model => model.init()));
    await seedDatabase(db);
    const campaign = await db.collection('campaigns').findOne({ status: 'active' });
    const buyer = await db.collection('users').findOne({ email: 'ft-demo-investor-1@example.test' });
    const client = path.resolve(__dirname, '../../client');
    const config = path.join(scratch, 'vite.config.mjs');
    fs.writeFileSync(config, 'export default { preview: { proxy: { "/api": "http://127.0.0.1:3001" } } };');
    const viteDir = path.dirname(require.resolve('vite/package.json', { paths: [client] }));
    frontend = spawn(process.execPath, [path.join(viteDir, 'bin/vite.js'), 'preview', '--host', host, '--port', '5174', '--strictPort', '--config', config],
      { cwd: client, windowsHide: true, stdio: 'ignore' });
    await waitFor(async () => (await fetch(origin + '/api')).ok, 'test frontend');
    const browser = process.env.FT_BROWSER_EXE ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    chrome = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9231',
      `--user-data-dir=${path.join(scratch, 'profile')}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    await waitFor(async () => (await fetch('http://127.0.0.1:9231/json/version')).ok, 'Chrome');
    const page = await (await fetch('http://127.0.0.1:9231/json/new?about:blank', { method: 'PUT' })).json();
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    let counter = 0;
    const pending = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const callback = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) callback.reject(Error(message.error.message)); else callback.resolve(message.result);
      }
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++counter; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    await call('Page.navigate', { url: origin + '/login' });
    await waitFor(() => evaluate('Boolean(document.querySelector("#login-email"))'), 'login page');
    assert.equal(await evaluate('isSecureContext'), false);
    assert.equal(await evaluate('typeof crypto.randomUUID'), 'undefined');
    await evaluate(`(() => { const set=(selector,value)=>{const el=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));};set('#login-email','ft-demo-investor-1@example.test');set('#login-password','Synthetic-LAN-Investor-2026');document.querySelector('form').requestSubmit();return true;})()`);
    await waitFor(() => evaluate('location.pathname !== "/login"'), 'synthetic sign-in');
    await call('Page.navigate', { url: `${origin}/campaigns/${campaign._id.toHexString()}` });
    await waitFor(() => evaluate('Boolean(document.querySelector("[data-testid=checkout-wallet-balance]"))'), 'checkout wallet');
    await evaluate('document.querySelector("#campaign-checkout form").requestSubmit()');
    await waitFor(() => evaluate('Boolean(document.querySelector("dialog[open]"))'), 'purchase confirmation');
    await evaluate('document.querySelector("dialog[open] form").requestSubmit()');
    await waitFor(async () => await db.collection('investments').countDocuments({ campaignId: campaign._id, investorId: buyer._id }) === 1, 'purchase commit');
    await waitFor(() => evaluate('!document.querySelector("dialog[open]")'), 'successful confirmation');
    const investment = await db.collection('investments').findOne({ campaignId: campaign._id, investorId: buyer._id });
    assert.match(investment.idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(await db.collection('transactions').countDocuments({ investmentId: investment._id, type: 'investment_debit' }), 1);
    assert.equal((await db.collection('campaigns').findOne({ _id: campaign._id })).remainingUnits, campaign.remainingUnits - 1);
    console.log('PASS ordinary HTTP LAN checkout: one investment, one debit and one reserved unit; UUID v4 generated without randomUUID.');
    socket.close();
  } finally {
    chrome?.kill(); frontend?.kill();
    const db = app.get(getConnectionToken());
    if (db.name === database) await db.dropDatabase();
    await app.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
