# n8n-nodes-lula-state-relay

Share document state, prevent duplicate events, and react to document updates across independent n8n workflows using **State Relay**.

## Installation

Install directly from the n8n Community Nodes panel:

1. Go to **Settings > Community Nodes**.
2. Select **Install**.
3. Enter `n8n-nodes-lula-state-relay` and confirm.

## Credentials

1. Create an account in State Relay and generate an **API Key**.
2. In n8n, create a new **State Relay API** credential.
3. Paste your **API Key** and keep the default **Base URL** (`https://api.staterelay.io` or your instance URL).

## Operations

### State Relay (Document)

- **Create or Update:** Creates a new document or replaces an existing document with the provided JSON data. Requires a unique `Event ID` for idempotent writes.
  > **Note:** Create or Update replaces the full document content. To update only specific fields, use **Get** first, modify the JSON, and write it back.
- **Get:** Retrieves the current version and data of a document.
- **Delete:** Permanently deletes a document and its history.
- **Check Event:** Records an `Event ID` for a document and returns a single output with `admitted` (`true` or `false`), `status` (`new` or `duplicate`), and `version`. Use an **IF** node downstream to decide how to handle duplicates.

### State Relay Trigger

- **Document Updated:** Starts a workflow whenever a document is created or updated. Optionally filter by a specific **Document ID**.

## Guarantees & Limits

- **Idempotent writes:** Repeating **Create or Update** with the same `Event ID` does not modify the document or increment its version.
- **Admission marker:** **Check Event** records event admission only; it does not track completion of downstream external work.
- **At-least-once delivery:** **State Relay Trigger** delivers updates at least once with automatic retries.
- **Limits & Retention:** Maximum payload size is 256 KB per document. Inactive documents expire automatically after 30 days of inactivity.

## Example: Idempotent Payment Webhook

1. Receive a payment webhook in n8n (even if the provider sends 10 identical retries simultaneously).
2. Pass `order_id` as **Document ID** and `payment_event_id` as **Event ID** into **State Relay > Check Event**.
3. Add an **IF** node checking `{{$json.admitted}} === true`.
4. Only the first request continues to fulfill the order; duplicates stop cleanly.

## License

[MIT](LICENSE)