# Endpoints & Demo Script

## Auth

All `/v1` endpoints except webhooks require the `x-api-key` header (seeded key: `demo-key`). The project is derived from the key, never from the request body — one tenant's key can never read another tenant's data.

Webhooks carry no API key (the PSP doesn't have one); their authenticity comes from the webhook signature, verified inside the provider adapter.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/v1/checkouts` | Create one-time payment |
| GET | `/v1/payments/:id` | Get one payment |
| GET | `/v1/payments?orderReference=` \| `?subscriptionId=` \| `?customerExternalId=` | List payments (exactly one filter) |
| POST | `/v1/subscriptions` | Create subscription (charges immediately) |
| GET | `/v1/subscriptions/:id` | Get subscription |
| DELETE | `/v1/subscriptions/:id` | Cancel subscription |
| POST | `/v1/webhooks/:provider` | PSP webhook intake (signature-verified, no API key) |
| POST | `/dev/webhooks/:provider/deliver` | Dev helper: simulate a PSP webhook delivery |
| POST | `/dev/billing/run` | Dev helper: trigger one billing tick (production: cron) |
| GET | `/dev/seed-info` | Dev helper: seeded ids for the demo |

List filters: `orderReference` groups attempts of one one-time purchase, `subscriptionId` groups recurring charges, `customerExternalId` returns a customer's full history across both flows. The customer is addressed by the consuming project's own user id, not this service's UUID.

## Demo script (Bruno collection order)

| # | Request | Shows |
|---|---|---|
| 01 | Create checkout | One-time payment: `created → pending`, returns `nextAction` redirect URL |
| 02 | Get payment | Payment state, tenant-scoped by API key |
| 03 | Deliver webhook (success) | PSP confirms async: `pending → succeeded`. Webhooks are the source of truth |
| 04 | Deliver webhook (duplicate) | Same `eventId` redelivered — dedup layer 1 (unique constraint) ignores it |
| 05 | Deliver webhook (stale) | Late/out-of-order event — dedup layer 2 (transition map) rejects it |
| 06 | Seed info | Ids needed for the subscription requests |
| 07 | Create subscription | Immediate first charge via saved method, idempotency key |
| 08 | Get subscription | Period bounds, `next_billing_at`, retry count |
| 09 | Run billing | Manual billing tick. Due subscriptions charged; failures enter dunning (1/3/7-day retries, hard declines cancel immediately) |
| 10 | Cancel subscription | `active → canceled`, billing stops |
| 11 | List payments by order reference | All attempts of one purchase |
| 12 | Webhook with bad signature | Adapter rejects with 401 — signature is the webhook's auth |
| 13 | List payments by subscription | All recurring charges of one subscription |
| 14 | List payments by customer | Full history across one-time and subscriptions |

Each Bruno request also has a **Docs** tab with the same explanation inline.
