# Local ↔ Cloud sync (design only — not built)

## Ownership (avoids most conflicts)
| Data | Source of truth | Direction |
| --- | --- | --- |
| Menu, modifiers, coupons, zones, staff, roles | Cloud | cloud → local |
| Orders, payments, shifts, stock movements, audit | The branch (local) | local → cloud |
| Item sold-out flag | Branch | local → cloud |
| Ratings, delivery orders placed online | Cloud until accepted, then branch | both |

## Mechanism
- Every synced table gets `updatedAt` and `originId`. Ids are already globally unique (cuid).
- Local writes append to an `Outbox(seq, table, rowId, op, payload)` table in the same transaction.
- The branch agent pushes batches to `POST /sync/push` with a per-branch key; the cloud applies them
  idempotently (upsert by id, ignore `seq` ≤ last applied) and returns the last applied `seq`.
- The branch pulls cloud-owned changes with `GET /sync/pull?since=<cursor>`.
- Money rows are append-only, so there is nothing to merge. Stock is rebuilt from movements, never copied.

## Online orders while the branch is offline
The cloud marks the branch offline after missed heartbeats and pauses online ordering with a clear message,
so no order is silently lost.

## Open points
Order number ranges per origin, key rotation, and schema version checks before a push.
