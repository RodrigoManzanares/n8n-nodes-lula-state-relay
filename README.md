# n8n-nodes-lula-state-relay

Share atomic document state, prevent duplicate webhooks, and react to granular state changes across independent n8n workflows using **Lula State Relay**.

## Installation

Install directly from the n8n Community Nodes panel:

1. Go to **Settings > Community Nodes**.
2. Select **Install**.
3. Enter `n8n-nodes-lula-state-relay` and confirm.

## Credentials

1. Sign in at [Lula State Relay](https://lulastaterelay.com) and generate an **API Key** under **API Keys**.
2. In n8n, create a new **State Relay API** credential.
3. Paste your **API Key** and set the **Base URL** to your engine URL (e.g. `https://api.lulastaterelay.com`).

## Operations

### Lula State Relay (Document)

All document operations are scoped by **Collection** (defaults to `default`) and **Document ID**.

- **Check Event:** Records an `Event ID` for a document without modifying state or firing webhooks. Returns `admitted` (`true` or `false`), `status` (`new` or `duplicate`), and `version`. Connect an **IF** node downstream to stop duplicates.
- **Create or Update:** Creates a new document or replaces an existing one with the provided JSON data. Requires a unique `Event ID` for idempotent writes.
  > **Note:** Create or Update replaces the full document content. To update only specific fields, use **Get** first, modify the JSON, and write it back.
- **Get:** Retrieves the current version and JSON data of a document.
- **Delete:** Permanently deletes a document and its history.

### Lula State Relay Trigger

Starts a workflow automatically when matching state changes occur.

**Events:**
- **Any Change (Created & Updated):** Fires on both document creation and subsequent updates.
- **Document Created:** Fires only when a document is created (`v1`).
- **Document Updated (Changes Only):** Fires only on updates to existing documents.
- **Status Changed:** Fires when the document's `status` field changes.
- **Field Changed:** Fires when a specific field changes.

**Scope (Listen To):**
- **All Documents:** Listen to events across every collection.
- **Collection:** Filter events to a specific collection (e.g. `orders`, `stripe`).
- **Specific Document:** Filter events to a single `Document ID` within a collection.

## Guarantees & Limits

- **Atomic & idempotent writes:** Concurrent requests for the same document are serialized on Cloudflare Durable Objects. Repeating **Create or Update** with the same `Event ID` does not modify the document or increment its version.
- **Admission marker:** **Check Event** records event admission only; it does not track completion of downstream external work.
- **At-least-once delivery:** **Lula State Relay Trigger** delivers signed webhooks (`X-Relay-Signature`) with automatic retries and Dead Letter Queue (DLQ) fallback.
- **Limits & Retention:** Maximum payload size is 256 KB per document. Inactive documents expire automatically after 30 days of inactivity.

## Example: Idempotent Payment Webhook

1. Receive a payment webhook in n8n (even if the provider sends 10 identical retries simultaneously).
2. Pass `order_id` as **Document ID** and `payment_event_id` as **Event ID** into **Lula State Relay > Check Event**.
3. Add an **IF** node checking `{{ $json.admitted }} === true`.
4. Only the first request continues to fulfill the order (if you also save state with **Create or Update** on the same document, append a suffix such as `{{ $json.event_id }}_upsert` so it is recorded as its own write). Duplicates stop cleanly.

## License

[MIT](LICENSE)