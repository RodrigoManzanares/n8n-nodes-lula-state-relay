import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

function mapStatusToMessage(statusCode?: number): string | undefined {
	switch (statusCode) {
		case 401:
			return 'The API key is invalid or expired. Create a new API key in State Relay.';
		case 404:
			return "The document in the parameter 'Document ID' was not found. Verify the document ID.";
		case 409:
			return "The event in the parameter 'Event ID' has already been processed. Use a new event ID for a new event.";
		case 413:
			return 'The document data exceeds the allowed size. Reduce the payload or remove unnecessary fields.';
		case 422:
			return 'The document data is not valid JSON. Check the JSON syntax.';
		case 429:
			return 'The request limit was reached. Retry later or upgrade the plan.';
		default:
			return undefined;
	}
}

function simplifyDocument(response: IDataObject, fallbackCollection = 'default'): IDataObject {
	return {
		documentId: response.document_id,
		collection: response.collection ?? fallbackCollection,
		version: response.version,
		data: response.data ?? response.state ?? {},
		updatedAt: response.updated_at,
	};
}

export class StateRelay implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Lula State Relay',
		name: 'stateRelay',
		icon: { light: 'file:staterelay.svg', dark: 'file:staterelay.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Share document state and prevent duplicate events across workflows',
		defaults: {
			name: 'Lula State Relay',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'stateRelayApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Document',
						value: 'document',
					},
				],
				default: 'document',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['document'],
					},
				},
				options: [
					{
						name: 'Check Event',
						value: 'checkEvent',
						action: 'Check event admission',
						description: 'Record an event ID and check whether it is new or a duplicate',
					},
					{
						name: 'Create or Update',
						value: 'upsert',
						action: 'Create or update a document',
						description: 'Create a new record, or update the current one if it already exists (upsert)',
					},
					{
						name: 'Delete',
						value: 'delete',
						action: 'Delete a document',
						description: 'Permanently delete a document',
					},
					{
						name: 'Get',
						value: 'get',
						action: 'Get a document',
						description: 'Retrieve the current state of a document',
					},
				],
				default: 'upsert',
			},
			{
				displayName: 'Collection',
				name: 'collection',
				type: 'string',
				required: true,
				default: 'default',
				placeholder: 'e.g. orders or stripe_payments',
				description: 'Collection namespace where the document is stored',
				displayOptions: {
					show: {
						resource: ['document'],
					},
				},
			},
			{
				displayName: 'Document ID',
				name: 'documentId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. order1001',
				description: 'Unique identifier of the document',
				displayOptions: {
					show: {
						resource: ['document'],
					},
				},
			},
			{
				displayName: 'Update Mode',
				name: 'updateMode',
				type: 'options',
				required: true,
				noDataExpression: true,
				options: [
					{
						name: 'Merge (Recommended)',
						value: 'merge',
						description: 'Update only the provided fields and keep existing fields intact',
					},
					{
						name: 'Replace',
						value: 'replace',
						description: 'Replace the entire document content with the provided JSON',
					},
				],
				default: 'merge',
				description: 'How to apply the incoming JSON to an existing document',
				displayOptions: {
					show: {
						resource: ['document'],
						operation: ['upsert'],
					},
				},
			},
			{
				displayName: 'Event ID',
				name: 'eventId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. stripe_evt_1001',
				description: 'Unique identifier for idempotent processing of this event',
				displayOptions: {
					show: {
						resource: ['document'],
						operation: ['checkEvent'],
					},
				},
			},
			{
				displayName: 'Document Data',
				name: 'documentData',
				type: 'json',
				required: true,
				default: '{}',
				placeholder: 'e.g. {"status": "paid", "amount": 149}',
				description: 'JSON object to merge into or replace the document content',
				displayOptions: {
					show: {
						resource: ['document'],
						operation: ['upsert'],
					},
				},
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description: 'Whether to return a simplified version of the response instead of the raw data',
				displayOptions: {
					show: {
						resource: ['document'],
						operation: ['upsert', 'get'],
					},
				},
			},
			{
				displayName: 'Additional Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: {
						resource: ['document'],
						operation: ['upsert'],
					},
				},
				options: [
					{
						displayName: 'Event ID',
						name: 'eventId',
						type: 'string',
						default: '',
						placeholder: 'Leave empty to auto-generate',
						description:
							'Optional unique ID to deduplicate this write. Leave empty to generate one automatically.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const credentials = await this.getCredentials('stateRelayApi');
		const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const collection =
					(this.getNodeParameter('collection', i, 'default') as string).trim() || 'default';
				const documentId = this.getNodeParameter('documentId', i) as string;

				if (operation === 'upsert') {
					const updateMode = this.getNodeParameter('updateMode', i, 'merge') as 'merge' | 'replace';
					const additionalOptions = this.getNodeParameter('additionalOptions', i, {}) as IDataObject;
					const eventId = ((additionalOptions.eventId as string) || '').trim();
					const rawData = this.getNodeParameter('documentData', i);
					const simplify = this.getNodeParameter('simplify', i) as boolean;

					let parsedData: IDataObject;
					if (typeof rawData === 'string') {
						try {
							parsedData = JSON.parse(rawData) as IDataObject;
						} catch {
							throw new NodeOperationError(
								this.getNode(),
								'The document data is not valid JSON. Check the JSON syntax.',
								{ itemIndex: i },
							);
						}
					} else {
						parsedData = rawData as IDataObject;
					}

					if (parsedData === null || typeof parsedData !== 'object' || Array.isArray(parsedData)) {
						throw new NodeOperationError(
							this.getNode(),
							'The document data must be a JSON object.',
							{ itemIndex: i },
						);
					}

					const body: IDataObject = {
						document_id: documentId,
						collection,
						mode: updateMode,
						data: parsedData,
					};
					const headers: IDataObject = {
						'X-Collection': collection,
					};
					if (eventId) {
						body.event_id = eventId;
						headers['Idempotency-Key'] = eventId;
					}

					const options: IHttpRequestOptions = {
						method: 'PUT',
						url: `${baseUrl}/v1/documents/${encodeURIComponent(documentId)}/upsert`,
						headers,
						qs: {
							collection,
						},
						body,
						json: true,
					};

					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'stateRelayApi',
						options,
					)) as IDataObject;

					const output = simplify
						? {
								...simplifyDocument(response, collection),
								eventId: response.event_id,
								isDuplicate: Boolean(response.is_duplicate),
							}
						: response;

					returnData.push({ json: output, pairedItem: { item: i } });
				} else if (operation === 'checkEvent') {
					const eventId = ((this.getNodeParameter('eventId', i) as string) || '').trim();

					const options: IHttpRequestOptions = {
						method: 'PUT',
						url: `${baseUrl}/v1/documents/${encodeURIComponent(documentId)}/upsert`,
						headers: {
							'X-Collection': collection,
							'Idempotency-Key': eventId,
						},
						qs: {
							collection,
						},
						body: {
							document_id: documentId,
							collection,
							event_id: eventId,
							mode: 'deduplicate_only',
						},
						json: true,
					};

					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'stateRelayApi',
						options,
					)) as IDataObject;

					const isDuplicate = Boolean(response.is_duplicate);

					returnData.push({
						json: {
							documentId: response.document_id ?? documentId,
							collection: response.collection ?? collection,
							eventId: response.event_id ?? eventId,
							admitted: !isDuplicate,
							status: isDuplicate ? 'duplicate' : 'new',
							version: response.version,
						},
						pairedItem: { item: i },
					});
				} else if (operation === 'get') {
					const simplify = this.getNodeParameter('simplify', i) as boolean;

					const options: IHttpRequestOptions = {
						method: 'GET',
						url: `${baseUrl}/v1/documents/${encodeURIComponent(documentId)}`,
						headers: {
							'X-Collection': collection,
						},
						qs: {
							collection,
						},
						json: true,
					};

					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'stateRelayApi',
						options,
					)) as IDataObject;

					returnData.push({
						json: simplify ? simplifyDocument(response, collection) : response,
						pairedItem: { item: i },
					});
				} else if (operation === 'delete') {
					const options: IHttpRequestOptions = {
						method: 'DELETE',
						url: `${baseUrl}/v1/documents/${encodeURIComponent(documentId)}`,
						headers: {
							'X-Collection': collection,
						},
						qs: {
							collection,
						},
						json: true,
					};

					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'stateRelayApi',
						options,
					)) as IDataObject;

					returnData.push({
						json: {
							deleted: Boolean(response.deleted ?? true),
							documentId: response.document_id ?? documentId,
							collection: response.collection ?? collection,
						},
						pairedItem: { item: i },
					});
				}
			} catch (err: any) {
				const statusCode = err?.statusCode ?? err?.response?.status;
				const friendlyMessage = mapStatusToMessage(statusCode);

				if (this.continueOnFail()) {
					returnData.push({
						json: {
							message: friendlyMessage ?? err.message,
							statusCode,
						},
						pairedItem: { item: i },
					});
					continue;
				}

				if (friendlyMessage) {
					throw new NodeApiError(this.getNode(), err, {
						message: friendlyMessage,
						itemIndex: i,
					});
				}
				throw new NodeApiError(this.getNode(), err, { itemIndex: i });
			}
		}

		return [returnData];
	}
}