# Payment Service — Design (short version)

Unified payment service for multiple projects. Multiple PSPs, one-time payments, subscriptions.

## Glossary

**PSP** = Payment Service Provider (Stripe, PayPal...) · **DTO** = Data Transfer Object (request/response shape) · **PK/FK/UK** = Primary/Foreign/Unique Key · **PAN** = raw card number (never stored) · **PCI** = card-security compliance standard · **3DS** = bank challenge step at checkout · **Idempotency key** = client-sent unique value preventing double charge · **Webhook** = PSP's HTTP callback to us · **Dedup** = ignoring repeated deliveries of same event · **Dunning** = retry/recovery process for failed recurring charges · **Hard decline** = unfixable failure (stolen card), skip retries · **Minor units** = cents; money stored as integers · **Outbox pattern** = notification written in same DB transaction as the change, sent by separate worker · **Reconciliation** = nightly compare vs PSP, catches lost webhooks · **Seam** = swap point (the `PaymentProvider` interface) · **Adapter** = per-PSP implementation of the seam · **Cron** = scheduled background job

## Architecture

Two deep modules, one seam:

- **`PaymentsService`** — the payments expert (`createCheckout`, `chargeSavedMethod`, `handleProviderWebhook`, `getPayment`, list queries), all logic inside: state machine (single-writer `transition()`), idempotency, double-payment guard, PSP routing, webhook dedup.
- **`SubscriptionsService`** — the schedule expert (`createSubscription`, `cancelSubscription`, `runBilling`): periods, `next_billing_at`, dunning. Never touches payment internals — asks `PaymentsService.chargeSavedMethod()` and acts on the outcome.
- **`PaymentProvider`** seam — one interface, one adapter per PSP plus a `FakeProvider` for tests. Adapters normalize PSP dialects (statuses, failure codes); PSP quirks never leak past the seam.

Deliberately not built: pass-through layers, repository-interface-per-table (nothing varies behind it), fat controllers. Abstraction only where something actually varies.

Testing: whole payment lifecycle tested through `PaymentService` + `FakeProvider` — no mocking internals.

## Database Schema

Types below are conceptual — on MySQL: `uuid` → `varchar(36)`, `timestamptz` → `datetime`, `jsonb` → `json`.

```mermaid
erDiagram
    projects ||--o{ project_providers : "offers PSPs"
    projects ||--o{ customers : has
    projects ||--o{ plans : defines
    customers ||--o{ payment_methods : saves
    customers ||--o{ subscriptions : holds
    plans ||--o{ subscriptions : prices
    subscriptions ||--o{ payments : "recurring charges"
    customers ||--o{ payments : "one-time (subscription_id null)"
    payments ||--o{ refunds : has
    payments ||--o{ webhook_events : "referenced by"

    projects {
        uuid id PK "primary key"
        text name "project display name"
        text api_key_hash "hashed API key - auth for service calls"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
    project_providers {
        uuid id PK "primary key"
        uuid project_id FK "owning project - UNIQUE(project_id, provider)"
        text provider "PSP code enum, e.g. fake_a / fake_b"
        jsonb credentials "PSP account credentials, encrypted at rest"
        bool is_active "PSP enabled on this project's checkout"
        int priority "default routing order when client picks no PSP"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
    customers {
        uuid id PK "primary key"
        uuid project_id FK "owning project - customers scoped per project"
        text external_id "user id inside consuming project, unique with project_id"
        text email "customer email for receipts"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
    payment_methods {
        uuid id PK "primary key"
        uuid customer_id FK "owning customer"
        text provider "PSP that issued the token"
        text provider_token "PSP tokenized method - never raw card data (PCI)"
        text type "card / wallet / bank"
        text last4 "last 4 digits for display"
        date expires_at "card expiry - dunning checks before charge"
        bool is_default "preferred method for recurring charges"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
    plans {
        uuid id PK "primary key"
        uuid project_id FK "owning project"
        text name "plan display name"
        int amount "price in minor units (cents) - never float"
        text currency "ISO 4217 code"
        text interval "billing interval unit - week / month / year"
        int interval_count "intervals per period, e.g. 3 + month = quarterly"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
    subscriptions {
        uuid id PK "primary key"
        uuid project_id FK "owning project"
        uuid customer_id FK "subscribing customer"
        uuid plan_id FK "what is billed"
        uuid payment_method_id FK "saved method charged each cycle"
        text idempotency_key UK "client-sent - same key returns existing subscription"
        text status "active / past_due / canceled"
        timestamptz current_period_start "paid period start"
        timestamptz current_period_end "paid period end - access until here"
        timestamptz next_billing_at "billing cron scans this"
        int retry_count "failed attempts in current dunning cycle"
        timestamptz canceled_at "when cancellation happened, nullable"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
    payments {
        uuid id PK "primary key"
        uuid project_id FK "owning project"
        uuid customer_id FK "paying customer"
        uuid subscription_id FK "nullable - null means one-time payment"
        text provider "PSP that processed this attempt"
        text provider_payment_id "PSP-side transaction id - indexed, webhook lookup key, nullable"
        int amount "minor units (cents) - never float"
        text currency "ISO 4217 code"
        text status "state machine enum - single writer transitions only"
        text idempotency_key UK "unique - guards against double charge"
        text order_reference "groups retry attempts of one purchase - indexed, null on subscription charges"
        text failure_code "unified decline enum - drives retry policy, nullable"
        text provider_failure_code "raw PSP decline code for support, nullable"
        text failure_message "human-readable failure description, nullable"
        jsonb provider_data "raw PSP response payload - audit evidence"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last status change time"
    }
    webhook_events {
        uuid id PK "primary key"
        text provider "PSP that sent the event"
        text provider_event_id "PSP event id - UNIQUE(provider, provider_event_id) dedups redelivery"
        uuid payment_id FK "related payment, nullable"
        jsonb payload "raw webhook body - audit evidence"
        timestamptz processed_at "when handled, null until processed"
        timestamptz created_at "when received"
        timestamptz updated_at "last modification time"
    }
    refunds {
        uuid id PK "primary key"
        uuid payment_id FK "refunded payment"
        int amount "minor units - partial refunds allowed"
        text status "pending / succeeded / failed"
        text provider_refund_id "PSP-side refund id"
        text reason "why refunded - support / dispute / goodwill"
        timestamptz created_at "row creation time"
        timestamptz updated_at "last modification time"
    }
```

Key decisions:

- **Money = integer minor units.** Never float.
- **One `payments` table for both flows** — `subscription_id` null = one-time.
- **Each retry = new `payments` row.** `order_reference` groups retries of one purchase.
- **Errors:** unified `failure_code` enum (drives retry policy) + raw `provider_failure_code` (support). Infra errors → logs, not rows.
- Unique constraints: `payments.idempotency_key` (no double charge), `subscriptions.idempotency_key` (no double subscription), `(provider, provider_event_id)` on webhook_events (no double processing).

## Payment State Machine

```mermaid
stateDiagram-v2
    [*] --> created
    created --> pending : sent to PSP
    created --> failed : sync decline
    pending --> succeeded : webhook
    pending --> failed : webhook
    pending --> requires_action : 3DS / redirect
    requires_action --> pending
    requires_action --> failed
    succeeded --> partially_refunded
    succeeded --> refunded
    partially_refunded --> refunded
```

```ts
const TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  created:            ['pending', 'failed'],
  pending:            ['succeeded', 'failed', 'requires_action'],
  requires_action:    ['pending', 'failed'],
  succeeded:          ['partially_refunded', 'refunded'],
  partially_refunded: ['refunded'],
  failed:             [],
  refunded:           [],
};
```

Single writer: `PaymentService.transition()` inside a DB transaction with `SELECT ... FOR UPDATE`. Webhooks are the source of truth. Duplicate and out-of-order webhooks get rejected by the map → no-ops, not bugs.

Subscriptions: `active ↔ past_due → canceled`. Retry schedule day 1/3/7; hard declines (stolen/expired card) skip retries.

## DTOs + Endpoints

`projectId` derived from API key, never from body.

```ts
interface CreateCheckoutDto {
  customerExternalId: string;
  amount: number;                  // minor units
  currency: string;                // ISO 4217
  provider?: PaymentProviderCode;  // omit = pick by project config
  orderReference: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

interface CheckoutResponseDto {
  paymentId: string;
  status: PaymentStatus;
  nextAction?: { type: 'redirect' | 'challenge_3ds'; url: string };
}

interface CreateSubscriptionDto {
  customerExternalId: string;
  planId: string;
  paymentMethodId: string;  // saved method to charge each cycle (setup flow deferred — see nice-to-haves)
  idempotencyKey: string;
}
```

```ts
interface PaymentProvider {
  readonly code: ProviderCode;
  initiatePayment(input: InitiatePaymentInput): Promise<ProviderPaymentResult>;
  chargeSavedMethod(input: ChargeTokenInput): Promise<ProviderPaymentResult>;
  parseWebhook(body: Record<string, unknown>, headers: Record<string, string>): WebhookEventParsed;
}
// full version adds createSetupSession (saved-method onboarding) and refund — both deferred
```

| Method | Path | Response |
|---|---|---|
| POST | `/v1/checkouts` | `CheckoutResponseDto` |
| POST | `/v1/subscriptions` | `SubscriptionDto` |
| GET | `/v1/subscriptions/:id` | `SubscriptionDto` |
| DELETE | `/v1/subscriptions/:id` | `SubscriptionDto` |
| GET | `/v1/payments/:id` | `PaymentDto` |
| GET | `/v1/payments?orderReference=` \| `?subscriptionId=` \| `?customerExternalId=` | `PaymentDto[]` (exactly one filter) |
| POST | `/v1/webhooks/:provider` | `200` |

Refund endpoint (`POST /v1/payments/:id/refunds`) designed but deferred — `refunds` table exists, flow does not.

`nextAction` pattern unifies redirect PSPs and API-first PSPs under one response shape — the central trick for "different PSPs, one checkout page".

## Billing Engine (own, not PSP-managed)

PSP subscription APIs differ and some PSPs lack them — owning the schedule keeps it unified. Cron scans `next_billing_at <= now()`, asks `PaymentsService.chargeSavedMethod()` (idempotency key = `subscription_id + period_start + retry_count`, crash-safe), then advances the period or applies dunning based on the outcome.

## Nice-to-Haves (deferred)

- **Smart PSP routing** — today the default is the `priority` column; later the same `resolveProvider()` seam can grow, with zero caller changes: rule-based routing (per currency/region), weighted split (sticky by customer hash — saved tokens live at one PSP), cost-based (cheapest fee for the amount), health-based demotion on rising error rates. Failover only on *infra* errors — a decline is an answer, never re-routed to another PSP.
- **Saved-method onboarding** — MVP assumes payment methods exist (seeded demo only). Real flow: new user → `createSetupSession` redirects to PSP's hosted card capture → tokenizes card → app creates `payment_methods` row → user can then subscribe. Without this, new customers hit a wall.
- Refund flow (`refunds` table exists, endpoint deferred); nightly reconciliation vs PSP (lost-webhook safety net); project-facing webhooks via outbox; disputes/chargebacks; multi-currency; proration/trials/coupons; sandbox mode.


