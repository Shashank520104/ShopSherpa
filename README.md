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
