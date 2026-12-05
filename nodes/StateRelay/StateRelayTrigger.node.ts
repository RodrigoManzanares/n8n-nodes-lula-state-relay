import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';

function resolveScopeTarget(scope: string, collection: string, documentId: string): string {
	if (scope === 'document') {
		return documentId.trim() || '*';
	}
	if (scope === 'collection') {
		const col = collection.trim();
		return col && col !== '*' ? `col:${col}` : '*';
	}
	return '*';
}

function resolveEvents(event: string): string[] {
	switch (event) {
		case 'document.created':
			return ['document.created'];
		case 'document.patched':
			return ['document.patched', 'field.changed', 'status.changed'];
		case 'status.changed':
			return ['status.changed'];
		case 'field.changed':
			return ['field.changed'];
		case 'document.updated':
		default:
			return ['document.created', 'document.patched', 'field.changed', 'status.changed'];
	}
}

export class StateRelayTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Lula State Relay Trigger',
		name: 'stateRelayTrigger',
		icon: 'file:staterelay.svg',
		group: ['trigger'],
		version: 1,
		description: 'Starts the workflow when a document is created or updated in State Relay',
		defaults: {
			name: 'Lula State Relay Trigger',
		},
		inputs: [],
		outputs: ['main'],
		credentials: [
			{
				name: 'stateRelayApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Any Change (Created & Updated)',
						value: 'document.updated',
						description: 'Triggers whenever a document is created or modified',
					},
					{
						name: 'Document Created',
						value: 'document.created',
						description: 'Triggers only when a new document is created (v1)',
					},
					{
						name: 'Document Updated (Changes Only)',
						value: 'document.patched',
						description: 'Triggers only when an existing document changes (ignores creation)',
					},
					{
						name: 'Status Changed',
						value: 'status.changed',
						description: 'Triggers only when the document status field changes',
					},
					{
						name: 'Field Changed',
						value: 'field.changed',
						description: 'Triggers when any field other than status changes',
					},
				],
				default: 'document.updated',
			},
			{
				displayName: 'Listen To',
				name: 'scope',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'All Documents',
						value: 'all',
						description: 'Receive updates for all documents across all collections',
					},
					{
						name: 'Collection',
						value: 'collection',
						description: 'Receive updates for all documents in a specific collection',
					},
					{
						name: 'Specific Document',
						value: 'document',
						description: 'Receive updates for a single document ID',
					},
				],
				default: 'all',
			},
			{
				displayName: 'Collection',
				name: 'collection',
				type: 'string',
				default: 'default',
				required: true,
				placeholder: 'e.g. orders or stripe_payments',
				description: 'The collection name to watch for updates',
				displayOptions: {
					show: {
						scope: ['collection'],
					},
				},
			},
			{
				displayName: 'Document ID',
				name: 'documentId',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. ORD-1017',
				description: 'The specific document ID to watch for updates',
				displayOptions: {
					show: {
						scope: ['document'],
					},
				},
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				const webhookId = webhookData.webhookId as string | undefined;

				if (!webhookId) {
					return false;
				}

				const currentUrl = this.getNodeWebhookUrl('default');
				const event = this.getNodeParameter('event', 'document.updated') as string;
				const scope = this.getNodeParameter('scope', 'all') as string;
				const collection =
					scope === 'collection' ? (this.getNodeParameter('collection', 'default') as string) : '';
				const documentId =
					scope === 'document' ? (this.getNodeParameter('documentId', '') as string) : '';

				const currentScopeTarget = resolveScopeTarget(scope, collection, documentId);
				const currentEventsKey = resolveEvents(event).join(',');

				const urlChanged = webhookData.webhookUrl !== currentUrl;
				const scopeChanged = webhookData.scopeTarget !== currentScopeTarget;
				const eventsChanged = webhookData.eventsKey !== currentEventsKey;

				if (urlChanged || scopeChanged || eventsChanged) {
					const credentials = await this.getCredentials('stateRelayApi');
					const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

					try {
						await this.helpers.httpRequestWithAuthentication.call(this, 'stateRelayApi', {
							method: 'DELETE',
							url: `${baseUrl}/v1/webhooks/${encodeURIComponent(webhookId)}`,
							json: true,
						});
					} catch {
						// Si ya estaba borrado o no existe en D1, continuamos para recrearlo
					}

					delete webhookData.webhookId;
					delete webhookData.webhookUrl;
					delete webhookData.scopeTarget;
					delete webhookData.eventsKey;
					return false;
				}

				return true;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				const event = this.getNodeParameter('event', 'document.updated') as string;
				const events = resolveEvents(event);
				const scope = this.getNodeParameter('scope', 'all') as string;
				const collection =
					scope === 'collection' ? (this.getNodeParameter('collection', 'default') as string) : '';
				const documentId =
					scope === 'document' ? (this.getNodeParameter('documentId', '') as string) : '';

				const credentials = await this.getCredentials('stateRelayApi');
				const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

				const body: IDataObject = {
					target_url: webhookUrl,
					events,
				};

				if (scope === 'document') {
					body.document_id = documentId.trim() || '*';
				} else if (scope === 'collection') {
					body.collection = collection.trim() || 'default';
				} else {
					body.document_id = '*';
				}

				const options: IHttpRequestOptions = {
					method: 'POST',
					url: `${baseUrl}/v1/webhooks`,
					body,
					json: true,
				};

				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					'stateRelayApi',
					options,
				)) as IDataObject;

				const webhookData = this.getWorkflowStaticData('node');
				webhookData.webhookId = response.webhook_id;
				webhookData.webhookUrl = webhookUrl;
				webhookData.scopeTarget =
					response.scope ?? resolveScopeTarget(scope, collection, documentId);
				webhookData.eventsKey = events.join(',');
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				const webhookId = webhookData.webhookId as string | undefined;

				if (!webhookId) {
					return true;
				}

				const credentials = await this.getCredentials('stateRelayApi');
				const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

				const options: IHttpRequestOptions = {
					method: 'DELETE',
					url: `${baseUrl}/v1/webhooks/${encodeURIComponent(webhookId)}`,
					json: true,
				};

				try {
					await this.helpers.httpRequestWithAuthentication.call(this, 'stateRelayApi', options);
				} catch {
					// Evita bloquear la desactivación del workflow si el webhook ya no existe
				}

				delete webhookData.webhookId;
				delete webhookData.webhookUrl;
				delete webhookData.scopeTarget;
				delete webhookData.eventsKey;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const body = this.getBodyData() as IDataObject;

		return {
			workflowData: [
				this.helpers.returnJsonArray({
					documentId: body.document_id,
					collection: body.collection ?? 'default',
					event: body.event,
					version: body.version,
					eventId: body.event_id,
					path: body.path ?? '*',
					patch: body.patch ?? {},
					data: body.snapshot ?? body.to ?? {},
					occurredAt: body.occurred_at,
				}),
			],
		};
	}
}