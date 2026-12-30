# Progress

| Phase | State |
| --- | --- |
| 1. Database, migrations, seed | ✅ |
| 2. API + integration tests (21 passing) | ✅ |
| 3. Realtime + notifications (rooms, web push, in-app) | ✅ server side |
| 4. packages/api-client + web-baladi | ⏳ next |
| 5. e2e | — |
| 6. web-layali | — |
| 7. web-saree3 | — |
| 8. Local mode | — |
| 9. Deploy files + CI | — |

## Continue from here
```bash
pnpm install
pg_ctlcluster 16 main start   # or any PostgreSQL; see .env.example
pnpm build && pnpm test
```
