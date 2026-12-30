# Architecture

## Layout
```
apps/api            NestJS + Prisma + PostgreSQL + Socket.IO
apps/web-baladi     Next.js, design 1 (warm daytime)
apps/web-layali     Next.js, design 2 (night lounge)
apps/web-saree3     Next.js, design 3 (fast food + kiosk)
packages/contracts  Zod schemas, types, state machine, bill math, realtime topics, notification texts
packages/api-client Typed REST + realtime client, headless React hooks (no UI)
packages/config     tsconfig base
infra/              docker compose, Dockerfiles, deploy blueprint
e2e/                Playwright
```
The three web apps share **logic only**. No UI component is shared; each has its own markup and CSS.

## Decisions
| # | Decision | Why |
| - | --- | --- |
| 1 | Money is an integer number of piasters | No float rounding |
| 2 | Only the server prices orders (`computeBill` in contracts is also used by clients for previews) | Client prices are never trusted |
| 3 | Order item rows snapshot name and prices | Menu edits never change old orders |
| 4 | One order state machine in contracts | Same rules on server and UI |
| 5 | Realtime = "topic changed" events + refetch; notifications carry `kind` + params | No stale or leaked payloads; reconnect is trivial |
| 6 | Socket rooms are assigned by the server from the token; clients never ask to join | Room authorization cannot be bypassed |
| 7 | Every tenant table has `restaurantId`; every query is scoped by the token's restaurant | Multi-tenancy |
| 8 | `(restaurantId, idempotencyKey)` unique on orders | Safe retries and offline outbox |
| 9 | First order of a table session needs cashier acceptance; later ones auto-accept (setting) | Stops remote/prank orders |
| 10 | Images are stored in PostgreSQL | Works on ephemeral cloud disks and in local backups |
| 11 | VAPID keys are generated once and stored in the DB | No manual key setup |
| 12 | Web apps read the API URL at runtime; if unset they use `<current host>:4000` | Same image works on any LAN address |
| 13 | Plain CSS per app, fonts self-hosted via Fontsource | Offline local mode, distinct looks |
| 14 | Admin forms are driven by field definitions in api-client; each app renders them itself | Same behaviour, different design |

## Realtime rooms
`r:<rid>:cashier | kitchen | floor | managers | drivers`, `u:<userId>`, `r:<rid>:menu`, `s:<tableSessionId>`, `o:<orderId>`.

## Order state machine
```
PENDING → ACCEPTED → PREPARING → READY → SERVED (dine-in, takeaway) → PAID
                                       → OUT_FOR_DELIVERY → DELIVERED → PAID
PENDING → REJECTED;  PENDING|ACCEPTED|PREPARING|READY|OUT_FOR_DELIVERY → CANCELLED
```
Payments are separate rows. An order becomes PAID when it is fully paid **and** served/delivered.

## Local mode
`infra/local.sh` detects the LAN IP, starts Postgres + API + the three web apps with Docker Compose and prints URLs and QR codes.
No internet: no Web Push; WebSocket only. Service workers need a secure context, so PWA install works on the host
machine (`http://localhost`), not on other devices over plain HTTP.

## Phases
1. Database, migrations, seed
2. API + integration tests
3. Realtime + notifications
4. web-baladi (all roles)
5. End-to-end tests
6. web-layali
7. web-saree3
8. Local mode
9. Deploy files + CI
