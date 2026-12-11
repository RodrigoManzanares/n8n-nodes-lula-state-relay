# n8n-nodes-lula-state-relay

Let your n8n workflows react to each other without wiring them together. One workflow updates a record in **Lula State Relay**, and every workflow subscribed to that change starts on its own. Writes are atomic and versioned, and duplicate events are blocked.

## Quick example

An order moves from `pending` to `paid`, and a separate invoicing workflow starts. Neither workflow knows the other exists.

1. In the payment workflow, add **Lula State Relay** → **Create or Update**. Set Collection to `orders`, Document ID to your order ID, update mode to **Merge**, and save `{"status": "paid"}`.
2. In the invoicing workflow, add **Lula State Relay Trigger**. Choose **Status Changed**, set **To Status** to `paid`, and listen to the `orders` collection. Activate the workflow.
3. Run the payment workflow. The invoicing workflow starts with the updated record.

Ready-made workflows you can import into n8n are in the [documentation](https://lulastaterelay.com/docs#templates).

## Installation

Install from the n8n Community Nodes panel:

1. Go to **Settings > Community Nodes**.
2. Select **Install**.
3. Enter `n8n-nodes-lula-state-relay` and confirm.

## Credentials

1. Sign in at [Lula State Relay](https://lulastaterelay.com/) and create an API key under **API Keys**. The free plan includes 10,000 operations a month and needs no credit card.
2. In n8n, create a new **State Relay API** credential.
3. Paste your API key and set the **Base URL** to `https://api.lulastaterelay.com`.

## Nodes

### Lula State Relay

All operations are scoped by **Collection** (defaults to `default`) and **Document ID**.

- **Create or Update:** saves a JSON document and creates a new version. Choose **Merge** to change only the fields you send and keep the rest, or **Replace** to overwrite the whole document. Use Merge when several workflows write to the same document. If two writers change the same field, the last write wins.
- **Get:** returns the current version and JSON data of a document.
- **Delete:** permanently deletes a document and its history.
- **Check Event:** records an **Event ID** for a document without changing its state or firing webhooks. It returns `admitted` (`true` or `false`), `status` (`new` or `duplicate`) and `version`. Add an **IF** node after it to stop duplicates.

Check Event and Create or Update keep their event IDs separate, so you can pass the same ID to both.

### Lula State Relay Trigger

Starts a workflow when a matching change happens.

**Events**

- **Any Change (Created & Updated):** document created or updated.
- **Document Created:** only when a document is created (`v1`).
- **Document Updated (Changes Only):** only updates to existing documents.
- **Status Changed:** when the `status` field changes. Optionally set **From Status** and **To Status** to react to one transition, such as `pending` to `paid`.
- **Field Changed:** when a field you choose changes.

**Listen to**

- **All Documents:** every collection.
- **Collection:** one collection, such as `orders`.
- **Specific Document:** a single Document ID within a collection.

The trigger verifies the `X-Relay-Signature` header for you. Give the subscription a name so you can recognize it in the dashboard.

**What the workflow receives**

```json
{
  "event": "status.changed",
  "event_id": "order_2001_paid",
  "collection": "orders",
  "document_id": "ORD-2001",
  "version": 2,
  "path": "status",
  "from": { "status": "pending", "amount": 149 },
  "to": { "status": "paid", "amount": 149 },
  "patch": { "status": "paid" },
  "snapshot": { "status": "paid", "amount": 149 },
  "occurred_at": "2026-12-10T10:45:00.000Z"
}