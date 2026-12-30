# SellFlow (Phase 1)
Needs Node 22 and Docker. Keep the folder path free of `&` and other special characters.

1. Copy `.env.example` to `.env` and change the passwords (the same value in each matching pair).
2. `docker compose up -d` then `npm ci` then `npm run db:migrate`
3. Terminal 1: `npm run dev:api`
4. Terminal 2: `cd apps/web`, `npm ci`, `npm run dev`
5. Open http://localhost:3000/en/register. Email codes print in terminal 1.

Tests (macOS or Linux shell, database running): export the values in `.env`, then `npm test`.

Production: set `REDIS_URL`, set `TRUST_PROXY` to match the proxy, keep
`DB_POOL_SIZE` × API instances below PostgreSQL's connection limit, and add an email provider.

**Required in production:** route `/api` through `infra/Caddyfile` (not tested yet). The Next.js
rewrite is for development only: it does not pass the visitor's IP, so all visitors share
one rate limit, and a caller can fake the address.
# SellFlow
