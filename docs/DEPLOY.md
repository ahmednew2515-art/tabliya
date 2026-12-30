# Cloud deployment (free tiers)

| Part | Where | State |
| --- | --- | --- |
| web-baladi | https://tabliya-baladi.adhkari-app.workers.dev | deployed, waits for the API |
| web-layali | https://tabliya-layali.adhkari-app.workers.dev | deployed, waits for the API |
| web-saree3 | https://tabliya-saree3.adhkari-app.workers.dev | deployed, waits for the API |
| API | https://tabliya-api.onrender.com | not created yet |
| PostgreSQL | Neon | not created yet |

## Steps that need the owner's accounts
1. **Neon** (console.neon.tech): new project, region Frankfurt. Copy the **direct** connection string (not the pooled one; migrations need it).
2. **Render** (dashboard.render.com): New → Blueprint → pick the `tabliya` repository. `render.yaml` sets everything; paste the Neon string when asked for `DATABASE_URL`. Paste it only there, never in a chat or a file.
3. If Render gives a different address than `tabliya-api.onrender.com`, change `API_URL` in the three `apps/web-*/wrangler.jsonc` files and redeploy.
4. Open each site and place a full order before calling it working.

## Redeploying a web app
```bash
cd apps/web-baladi && pnpm cf:deploy          # normal
cd apps/web-baladi && pnpm cf:deploy:inline   # where the Workers assets upload is blocked
```

## Before real restaurants use it
- Set `SEED_DEMO` and `DEMO_MODE` to `false` (demo passwords are public) and start from an empty database.
- Create a restaurant: `OWNER_PASSWORD=... pnpm --filter @tabliya/api create-restaurant <slug> <nameAr> <nameEn> <email>` with `DATABASE_URL` set.
- Render's free service sleeps when idle, so the first request after a pause is slow. A live restaurant needs a paid instance.
