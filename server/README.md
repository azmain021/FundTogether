# FundTogether API

NestJS REST backend organized into controllers, services and feature modules,
with Mongoose as the MongoDB persistence layer.

From the repository root:

```bash
pnpm install
cp server/.env.example server/.env
# Set MONGODB_URI in server/.env before starting.
pnpm dev
```

This starts both the React frontend and the API. The API listens on port 3000
unless `PORT` is set. Development and verification use the isolated local replica set and an explicitly named test database. See the final demonstration guide for commands.

Set `AI_API_KEY` in `server/.env` to enable Groq reports under the owner’s
Analytics page. `AI_MODEL` defaults to `openai/gpt-oss-20b`. Use a model
that supports strict structured outputs. Owners can view metrics and open
saved reports without a Groq key.

Backend-only commands, from the repository root:

```bash
pnpm --filter server dev
pnpm --filter server build
pnpm --filter server test
pnpm --filter server test:e2e
```

See [the root README](../README.md) for setup and current feature status.

The [financial demonstration guide](../docs/Financial%20Demonstration%20Guide.md) documents the new F21–F25 endpoints, isolated replica-set setup and final tests. The [financial implementation report](../docs/Financial%20Implementation%20Report.md) explains settlement, repayment and deposit transactions.
