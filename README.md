# ShopSherpa

**Merchants publish once. People and their authorized AI assistants find, compare and buy with clear consent.**

## Architecture

ShopSherpa is built as an **11-service Microservice Architecture** where every service follows **MVC (Models, Views, Controllers, Routes)**:

- `api-gateway` (Port `3000`) — Reverse proxy, security headers, static web frontend
- `identity-service` (Port `4001`) — Auth, sessions, RBAC, addresses
- `merchant-service` (Port `4002`) — Merchant Portal, GSTIN checks, delivery rules, reliability score, ops review
- `catalogue-service` (Port `4003`) — Shared product catalogue, deduplication scoring, search & deterministic ranking
- `feed-service` (Port `4004`) — CSV/JSON feed ingestion, column mapping, test runs, formula-safe error export
- `pricing-service` (Port `4005`) — Single-source landed cost, GST, atomic stock reservations, quotes
- `agent-gateway-service` (Port `4006`) — External AI agent gateway (6 tools, MCP manifest, scopes, limits, revocation)
- `checkout-service` (Port `4007`) — Human-only purchase approval, idempotency, signed payment webhooks
- `sourcing-service` (Port `4008`) — B2B RFQs, sealed quotations, weighted comparison, company approvals, POs, 3-way match
- `fulfilment-service` (Port `4009`) — Order lifecycle, out-of-order shipment events, cancellations, returns & refunds
- `ai-gateway-service` (Port `4010`) — Local Ollama integration (`qwen3.5:4b` / `llama3.1:8b`) with JSON schema validation & word-search fallback

## Quick Start

1. **Seed the database** (Case Study 1 & Case Study 2):
   ```bash
   npm run seed
   ```
2. **Start all microservices & web app**:
   ```bash
   npm start
   ```
   Open `http://127.0.0.1:3000` in your browser.

3. **Run the PRD acceptance test suite**:
   ```bash
   npm test
   ```

4. **Run the mock external AI agent** (`good`, `greedy`, `burst`, `liar`, `curious`):
   ```bash
   node scripts/test-agent.js good
   ```

## Demo Accounts (Password: `sherpa123`)

- **Consumer:** `neha@example.in` (Neha Kapoor)
- **Merchant Owner:** `ashok@sahyadri.in` (Sahyadri Home Store)
- **Catalogue Manager:** `pallavi@sahyadri.in` (Sahyadri Home Store)
- **Business Requester:** `imtiaz@trimurti.in` (Trimurti Warehousing)
- **Purchase Approver:** `shalini@trimurti.in` (Trimurti Warehousing)
- **Platform Operator:** `rohini@shopsherpa.in` (ShopSherpa Operations)

## Known Limitations

- **Database Engine:** Uses embedded `node:sqlite` (`WAL` mode + `BEGIN IMMEDIATE` locks) for zero-setup local demonstration instead of a managed PostgreSQL instance with Row-Level Security (`docker-compose.yml` is provided for containerized PostgreSQL setup).
- **External Adapters:** Payment partner webhooks (`HMAC-SHA256` signed) and delivery carrier tracking events are simulated locally; no real money or courier dispatches occur.
- **Feed Formats:** CSV, JSON, and API stock batch feeds are parsed natively; binary `.xlsx` spreadsheet uploads require an external Excel parser if added in production.
- **AI Gateway Fallback:** When local Ollama (`qwen3.5:4b`) is not running or times out, natural-language search automatically falls back to deterministic pattern + word search.

## Architecture Decision Note

- **What Changed:** Implemented 11 independent TypeScript microservices following MVC (`models/`, `views/`, `controllers/`, `routes/`) communicating over HTTP/JSON via `api-gateway`, with Node 24 native type-stripping and `tsc` strict checking.
- **Why:** Isolates external agent traffic (`agent-gateway-service`), keeps pricing and stock reservations in a single source of truth (`pricing-service`), and keeps AI prompt handling isolated (`ai-gateway-service`).
- **Alternatives Considered:** A single-process modular monolith; microservices were chosen for clear service boundaries while preserving a single-command startup (`npm start`).
- **Verification:** Verified with `npm run typecheck`, `npm run lint:comments`, and all 23 PRD acceptance tests (`T-01` through `T-23`) in `tests/prd-acceptance.test.ts`.

