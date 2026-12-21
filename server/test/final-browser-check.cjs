// Real headless Chromium browser smoke test for the isolated final demo.
const { spawn } = require('node:child_process');
const { mkdtempSync, writeFileSync, existsSync } = require('node:fs');
const os = require('node:os');
const pathModule = require('node:path');
const assert = require('node:assert/strict');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const base = process.env.FT_BROWSER_BASE ?? 'http://127.0.0.1:5173';
const browserPath = process.env.FT_BROWSER_EXE ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const output = mkdtempSync(pathModule.join(os.tmpdir(), 'fundtogether-browser-'));
const port = 9229;

async function waitFor(fn, label) {
  for (let i = 0; i < 100; i++) {
    try { const value = await fn(); if (value) return value; } catch { /* wait for page and application */ }
    await delay(200);
  }
  throw Error(`Timed out: ${label}`);
}

async function main() {
  assert(existsSync(browserPath));
  const chrome = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${port}`, `--user-data-dir=${pathModule.join(output, 'profile')}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  try {
    const version = await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), 'Chrome start');
    assert(version.Browser.includes('Chrome'));
    const page = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    let id = 0;
    const callbacks = new Map();
    socket.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.id && callbacks.has(msg.id)) {
        const cb = callbacks.get(msg.id);
        callbacks.delete(msg.id);
        if (msg.error) cb.reject(Error(msg.error.message));
        else cb.resolve(msg.result);
      }
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; callbacks.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })); });
    const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    await call('Page.enable'); await call('Network.enable');
    async function login(email, password) {
      await call('Network.clearBrowserCookies');
      await call('Page.navigate', { url: `${base}/login` });
      await waitFor(() => evaluate('Boolean(document.querySelector("#login-email"))'), 'login form');
      await evaluate(`(() => { const set = (selector, value) => { const el = document.querySelector(selector); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); }; set('#login-email', ${JSON.stringify(email)}); set('#login-password', ${JSON.stringify(password)}); document.querySelector('form').requestSubmit(); return true; })()`);
      await waitFor(() => evaluate('location.pathname !== "/login"'), 'sign-in');
    }
    const checks = [
      { email: 'ft-demo-owner@example.test', password: 'Synthetic-Final-Investor-2026', pages: [['/business/wallet', 'Simulated business deposits'], ['/business', 'Virtual repayment overview']] },
      { email: 'ft-demo-admin@example.test', password: 'Synthetic-Final-Admin-2026', pages: [['/admin', 'Virtual repayment overview'], ['/admin/reports', 'Virtual financial activity in selected date range']] },
      { email: 'ft-demo-investor-1@example.test', password: 'Synthetic-Final-Investor-2026', pages: [['/investor/portfolio', 'Virtual repayment overview'], ['/investor/history', 'Fully repaid'], ['/investor/wallet', 'Repayment received']] },
    ];
    for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
      await call('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: viewport.width < 600 });
      await call('Network.clearBrowserCookies');
      for (const [path, expected] of [['/', 'How funding works'], ['/marketplace', 'Search campaigns'], ['/campaigns/shobuj-bazar', 'Virtual amount'], ['/login', 'Log in']]) {
        await call('Page.navigate', { url: base + path });
        await waitFor(() => evaluate(`location.pathname === ${JSON.stringify(path)} && document.body.innerText.includes(${JSON.stringify(expected)})`), path);
        const result = await evaluate('({width:document.documentElement.scrollWidth, viewport:window.innerWidth})');
        assert(result.width <= result.viewport + 2, `Public page overflow at ${path} ${viewport.width}`);
        console.log('PASS', viewport.width, 'x', viewport.height, path, 'width', result.width);
      }
      for (const account of checks) {
        await login(account.email, account.password);
        for (const [path, expected] of account.pages) {
          await call('Page.navigate', { url: base + path });
          await waitFor(() => evaluate(`location.pathname === ${JSON.stringify(path)} && document.body.innerText.includes(${JSON.stringify(expected)}) && !document.body.innerText.includes('Loading repayments')`), path);
          await delay(300);
          const result = await evaluate('({width: document.documentElement.scrollWidth, viewport: window.innerWidth, text: document.body.innerText, alerts: [...document.querySelectorAll("[role=alert]")].map(el=>el.innerText)})');
          assert(result.width <= result.viewport + 2, `Horizontal overflow at ${path} ${viewport.width}: ${result.width} > ${result.viewport}`);
          assert(!result.alerts.some(alert => /Unable to load|Could not load|unavailable/i.test(alert)), `Data error at ${path}: ${result.alerts.join(', ')}`);
          if (path === '/business/wallet') {
            assert(result.text.includes('pending') || result.text.includes('Pending'));
            assert(result.text.includes('Simulated business withdrawals'));
            assert(result.text.includes('Request simulated withdrawal'));
          }
          if (path === '/investor/portfolio') assert(result.text.includes('Recovered principal'));
          if (path === '/admin') {
            assert(result.text.includes('Simulated business withdrawals'));
            await evaluate('([...document.querySelectorAll("button")].find(el => el.textContent.trim() === "Approve"))?.click()');
            await waitFor(() => evaluate('Boolean(document.querySelector("dialog[open]"))'), 'deposit confirmation dialog');
            await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await waitFor(() => evaluate('!document.querySelector("dialog[open]")'), 'keyboard dismissal');
          }
          if (path.endsWith('/wallet')) {
            await waitFor(() => evaluate('Boolean(document.querySelector("table tbody button"))'), 'transaction receipt link');
            await evaluate('document.querySelector("table tbody button").click()');
            await waitFor(() => evaluate('document.querySelector("dialog[open]")?.getAttribute("aria-label") === "Virtual transaction receipt"'), 'transaction receipt dialog');
            await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await waitFor(() => evaluate('!document.querySelector("dialog[open]")'), 'receipt keyboard dismissal');
          }
          const screenshot = await call('Page.captureScreenshot', { format: 'png' });
          writeFileSync(pathModule.join(output, `${viewport.width}-${path.replaceAll('/', '-')}.png`), Buffer.from(screenshot.data, 'base64'));
          console.log('PASS', viewport.width, 'x', viewport.height, path, 'width', result.width);
        }
      }
      const reason = `Browser withdrawal ${viewport.width} ${Date.now()}`;
      const withdrawalCard = 'section[aria-label="Simulated business withdrawals"]';
      const card = `document.querySelector(${JSON.stringify(withdrawalCard)})`;
      await login(checks[0].email, checks[0].password);
      await call('Page.navigate', { url: base + '/business/wallet' });
      await waitFor(() => evaluate(`Boolean(${card}?.querySelector('form input[type=number]'))`), 'withdrawal form');
      const balance = () => evaluate('fetch("/api/business/wallet/me").then(response=>response.json()).then(data=>data.balance)');
      const before = await balance();
      assert(before > 0, 'Synthetic business has available funds');
      await evaluate(`(() => { const form = ${card}.querySelector('form'); const [amount, reason] = form.querySelectorAll('input'); const set = (el, value) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); }; set(amount, '1'); set(reason, ${JSON.stringify(reason)}); })()`);
      await waitFor(() => evaluate(`!${card}.querySelector('form button').disabled`), 'withdrawal enabled');
      await evaluate(`${card}.querySelector('form button').click()`);
      await waitFor(() => evaluate(`${card}.innerText.includes('Withdrawal request submitted for administrator review') && ${card}.innerText.includes(${JSON.stringify(reason)})`), 'pending withdrawal');
      assert.equal(await balance(), before, 'Pending withdrawal altered balance');
      await login(checks[1].email, checks[1].password);
      await call('Page.navigate', { url: base + '/admin' });
      const requestRow = `([...${card}.querySelectorAll('li')].find(row => row.innerText.includes(${JSON.stringify(reason)})))`;
      await waitFor(() => evaluate(`Boolean(${card} && ${requestRow})`), 'admin withdrawal queue');
      await evaluate(`${requestRow}.querySelector('button').click()`);
      await waitFor(() => evaluate('document.querySelector("dialog[open]")?.getAttribute("aria-label") === "Confirm withdrawal decision"'), 'withdrawal decision dialog');
      await evaluate(`(() => { const dialog = document.querySelector('dialog[open]'); const input = dialog.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Approved synthetic expenses'); input.dispatchEvent(new Event('input', { bubbles:true })); })()`);
      await waitFor(() => evaluate('!document.querySelector("dialog[open] button[type=submit]").disabled'), 'withdrawal decision enabled');
      await evaluate('document.querySelector("dialog[open] button[type=submit]").click()');
      await waitFor(() => evaluate(`${card}.innerText.includes('Withdrawal decision recorded')`), 'approved withdrawal');
      await login(checks[0].email, checks[0].password);
      await call('Page.navigate', { url: base + '/business/wallet' });
      await waitFor(() => evaluate(`${card}?.innerText.includes(${JSON.stringify(reason)}) && document.body.innerText.includes('Simulated withdrawal')`), 'withdrawal receipt and status');
      assert.equal(await balance(), before - 1, 'Approved withdrawal did not debit exactly once');
      console.log('PASS', viewport.width, 'x', viewport.height, 'withdrawal approval workflow');
    }
    socket.close();
    console.log('Browser screenshots:', output);
  } finally { chrome.kill(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
