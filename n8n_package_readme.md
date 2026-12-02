# n8n-nodes-state-relay

[![npm version](https://img.shields.io/npm/v/n8n-nodes-state-relay.svg)](https://www.npmjs.com/package/n8n-nodes-state-relay)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

**State Relay** is a managed state and idempotency layer for n8n workflows.

Prevent duplicate webhook executions, share context across workflows and trigger downstream workflows when important fields change — without maintaining Redis, Postgres, Airtable or Google Sheets as intermediate state.

## Why use it?

Webhook providers often retry events after timeouts or network errors. Without idempotency, the same Stripe payment, Shopify order or WhatsApp message can trigger a workflow more than once.

State Relay gives each event a durable, atomic claim:

- New events continue to your main workflow.
- Duplicate events are routed to a separate output.
- Workflow state is stored as versioned JSON documents.
- Other workflows can subscribe to changes and filter by field or value.
- Failed or incomplete events can be replayed safely.

## Key features

### Atomic event guard

Use **Guard / Deduplicate Event** at the start of a webhook workflow.

Provide a stable event key, such as a Stripe `event.id`, Shopify order ID or WhatsApp message ID. State Relay atomically claims the event:

- Output 1 — **New**: the event has not been processed.
- Output 2 — **Duplicate**: the event was already claimed.

### Shared context

Store and update a JSON document across workflows:

- **Upsert Context** creates or merges a document.
- **Update Context** patches specific fields.
- **Get Shared Context** returns the latest snapshot and version.

Example: store a lead’s status, assigned owner, calendar event ID and payment state in one context.

### Cross-workflow triggers

Use **State Relay Trigger** to start another workflow when a document changes.

Subscribe to a collection, such as `stripe_payments` or `clinic_appointments`, and optionally filter by field:

- Trigger only when `status` changes.
- Trigger only when `status == "paid"`.
- Trigger only when `appointment_status == "confirmed"`.

### Event replay

Use **Replay Event** to re-dispatch a specific event, or the latest event, to active subscribers.

Use it for recovery after a temporary failure, a missed webhook delivery or a workflow change.

## Installation

### Community Nodes

1. In n8n, open **Settings > Community Nodes**.
2. Select **Install**.
3. Enter:

```text
n8n-nodes-state-relay
```

4. Confirm the installation.

> Community nodes installed from npm are available on self-hosted n8n instances. Unverified community nodes are not available on n8n Cloud. [n8n docs](https://docs.n8n.io/integrations/community-nodes/installation-and-management)

### Manual installation

```bash
cd ~/.n8n/nodes
npm install n8n-nodes-state-relay
```

Restart n8n after installing.

## Credentials

1. Create an account in the State Relay Developer Portal.
2. Generate an API key.
3. In n8n, create a **State Relay API** credential.
4. Paste your API key.
5. Save.

Your API key is sent only to the State Relay API over HTTPS.

## Example: prevent duplicate Stripe charges

1. Add a **Stripe Trigger** node.
2. Add **State Relay > Guard / Deduplicate Event**.
3. Set **Event Key** to `{{$json.id}}`.
4. Connect the **New** output to your payment workflow.
5. Connect the **Duplicate** output to a no-op or logging branch.

If Stripe retries the same event, only the first execution reaches your payment logic.

## Nodes

| Node | Purpose |
|---|---|
| **State Relay** | Guard events, upsert or patch context, get state and replay events |
| **State Relay Trigger** | Start a workflow when a subscribed document changes |

## License

MIT