# Progress

| Phase | State |
| --- | --- |
| 1. Database, migrations, seed | ✅ |
| 2. API + integration tests (21 passing) | ✅ |
| 3. Realtime + notifications (rooms, web push, in-app) | ✅ server side |
| 4. packages/api-client + web-baladi (all role screens) | ✅ |
| 5. e2e: dine-in + delivery journeys, screenshots (baladi) | ✅ |
| 6. web-layali (same journeys + screenshots) | ✅ |
| 7. web-saree3 + self-order kiosk (journeys + screenshots) | ✅ |
| 8. Local mode (Docker, verified with a full order over the network address) | ✅ |
| 9. CI (green on GitHub) · web apps on Cloudflare ✅ · API on Render + Neon: waiting for the owner's accounts (docs/DEPLOY.md) | ⏳ |

## Continue from here
```bash
pnpm install
pg_ctlcluster 16 main start   # or any PostgreSQL; see .env.example
createdb tabliya_test; createdb tabliya_e2e
pnpm build && pnpm test
APPS=baladi pnpm --filter @tabliya/e2e e2e        # journeys
APPS=baladi pnpm --filter @tabliya/e2e screens    # screenshots into e2e/screenshots/
```
Stop any API/web server you started by hand first: Playwright reuses whatever already listens on 4100/3001-3003.

For a new web app: keep the `data-testid` names used by `e2e/tests/*`, so the same journeys run on it.
