# API

Base URL `http://<host>:4000`. JSON everywhere. Money is integer piasters.
Errors: `{ "code": "sold_out", "message": "<Arabic>", "messageEn": "<English>" }`.
Input schemas live in `packages/contracts/src/schemas.ts`; response types in `types.ts`.

## Auth
`Authorization: Bearer <token>`. Three token kinds: **staff** (login), **guest** (table join), **order** (returned when a delivery/takeaway order is placed). Routes are staff-only unless listed under another section.

## Public
| Method | Path | Notes |
| --- | --- | --- |
| GET | /health, /push/key, /assets/:id, /public/demo | |
| POST | /auth/login | 10/min per IP |
| GET | /public/restaurants/:slug/menu, /zones | |
| POST | /public/restaurants/:slug/quote | Server-computed bill |
| POST | /public/restaurants/:slug/orders | Delivery / takeaway / kiosk, needs `idempotencyKey` |
| POST | /public/restaurants/:slug/assistant | Menu suggestion |
| GET | /public/tables/:qr | |
| POST | /public/tables/:qr/join | Guest token; shared session and cart |

## Guest (`/session`)
`GET /session`, `GET /session/cart`, `POST /session/cart/items`, `PATCH /session/cart/items/:id` (`qty: 0` removes),
`POST /session/orders`, `POST /session/calls`, `POST /session/pay-demo` (**demo, no real money**),
`POST /session/orders/:id/rating`, `GET /session/notifications`, `POST /session/notifications/read`, `POST /session/push`.

## Order tracking (`/track`)
`GET /track`, `POST /track/cancel` (while pending), `POST /track/rating`, `GET /track/notifications`, `POST /track/push`.

## Staff
| Path | Permission |
| --- | --- |
| GET /auth/me, /staff/menu, /staff/zones, /stations | any |
| GET /orders?scope=open\|today\|kitchen, GET /orders/:id | orders.view |
| POST /orders | orders.create |
| POST /orders/:id/accept, /reject | orders.accept |
| POST /orders/:id/cancel | orders.cancel |
| POST /orders/:id/serve | floor.use \| payments.take |
| POST /orders/:id/kitchen | kitchen.use |
| POST /orders/:id/discount · /payments · /refunds | discounts.apply · payments.take · refunds.apply |
| POST /orders/:id/assign · /out · /delivered | delivery.manage · delivery.drive |
| GET /delivery/drivers, POST /delivery/settle | delivery.manage (+shifts.use) |
| GET /driver/orders | delivery.drive |
| GET /floor, /calls; POST /sessions/:id/move (moves or merges), /close; /calls/:id/done | floor.use |
| POST /items/:id/availability | items.soldout |
| GET /shifts/current; POST /shifts/open, /close · GET /shifts | shifts.use · reports.view |
| GET /notifications?screen=, POST /notifications/read, /push | any |

## Admin (`/admin`)
`menu`, `categories`, `items`, `assets` (multipart `file`, ≤2 MB JPG/PNG/WebP), `stations` → menu.manage ·
`tables`, `tables/:id/rotate` → tables.manage · `users` → staff.manage · `roles/:id` → settings.manage ·
`zones` → zones.manage · `ingredients`, `ingredients/:id/stock`, `movements`, `items/:id/recipe` → inventory.manage ·
`coupons` → coupons.manage · `reports?from=YYYY-MM-DD&to=`, `ratings` → reports.view · `audit` → audit.view ·
`settings` → settings.manage.

## Realtime (Socket.IO)
Handshake `auth`: `{ token, screen? }` (`screen`: cashier | kitchen | floor | drivers) or `{ slug }` for menu-only.
Server → client only:
- `change { topic, id? }` — refetch. Topics: menu, orders, cart, floor, calls, notifications, shift, delivery, stock.
- `notify { id, kind, params, createdAt }` — render with `notificationText(kind, params, lang)`.
