# طبلية · Tabliya

«اللمة تطلب، والمطبخ يسمع» — QR menu, ordering, cashier, kitchen display, waiter, delivery and owner dashboard for restaurants and cafés.

| Folder | What it is |
| --- | --- |
| `apps/api` | NestJS + Prisma + PostgreSQL + Socket.IO |
| `apps/web-baladi` | Design 1: warm, daytime |
| `apps/web-layali` | Design 2: lounge at night |
| `apps/web-saree3` | Design 3: fast food, with a self-order kiosk at `/kiosk/<slug>` |
| `packages/` | Shared contracts, API client and hooks (no shared UI) |
| `infra/` | Docker files and local-mode scripts |

## Run it in a shop (no internet needed after the first build)
Needs Docker.
```bash
./infra/local.sh --demo                   # Linux / macOS, with demo data
./infra/local.sh --design saree3          # your own restaurant, another design
.\infra\local.ps1 -Demo                   # Windows
```
The script prints the Wi-Fi address and a QR code. The web app is on port 3000, the API on 4000.
Web push and offline install need HTTPS, so on the LAN live updates come over WebSocket.

## Develop
```bash
pnpm install
cp .env.example .env    # PostgreSQL 16
pnpm build
pnpm test               # needs a database ending in _test
pnpm --filter @tabliya/e2e e2e
```
Demo accounts: `owner|manager|cashier|kitchen|waiter|driver@lamma.demo` (or `@layl.demo`), password `tabliya123`. Demo mode only.

See `docs/` for business notes, architecture, API, sync design and progress.
