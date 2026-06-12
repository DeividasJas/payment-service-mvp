# Payment Service MVP

Unified payment service for multiple projects: one-time payments and subscriptions across multiple payment providers (PSPs), with an own billing engine.

- Design rationale, schema, state machines: [docs/design.md](docs/design.md)
- Endpoints + demo script: [docs/endpoints.md](docs/endpoints.md)


## Architecture

Two deep modules behind one seam: **`PaymentsService`** (payments expert — checkout, state machine with single-writer `transition()`, webhook dedup, idempotency) and **`SubscriptionsService`** (schedule expert — periods, billing, dunning), with the **`PaymentProvider`** interface hiding all PSP differences. Controllers are thin glue. Full rationale: [docs/design.md](docs/design.md).

## Stack

- **NestJS** (TypeScript) — API
- **MySQL 8** (Docker) — storage, TypeORM with `synchronize: true` (MVP only — real deployments use migrations)
- **Bruno** — API collection in [`bruno/`](bruno/), ordered as a demo script

`.env` is committed on purpose — demo credentials only, zero-setup run.

## Run

```bash
docker compose up -d db && npm install && npm run start:dev
```

- API on `http://localhost:3000`, MySQL on host port `3307`
- On startup the app seeds a demo project (API key `demo-key`), a plan, a customer `user-1`, and two saved payment methods: `tok_good` (always charges) and `tok_fail` (always declines — demos dunning)
- Seeded ids: `GET http://localhost:3000/dev/seed-info`

Optional — install [Bruno](https://www.usebruno.com/) and open `bruno/` as a collection to click through the demo in order:

```bash
brew install --cask bruno
```

## Clean up

```bash
docker compose down -v        # stop and remove DB container + data volume
brew uninstall --cask bruno   # if installed for the demo
```
