import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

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

interface ResolvedFilters {
	path?: string;
	from?: string;
	equals?: string;
}

function resolveFilters(context: IHookFunctions, event: string): ResolvedFilters | undefined {
	const additionalOptions = context.getNodeParameter('additionalOptions', {}) as IDataObject;

	if (event === 'status.changed') {
		const fromStatus = ((additionalOptions.fromStatus as string) || '').trim();
		const toStatus = ((additionalOptions.toStatus as string) || '').trim();
		if (!fromStatus && !toStatus) return undefined;
		return {
			path: 'status',
			...(fromStatus ? { from: fromStatus } : {}),
			...(toStatus ? { equals: toStatus } : {}),
		};
	}

	if (event === 'field.changed') {
		const fieldName = ((additionalOptions.fieldName as string) || '').trim();
		const fieldEquals = ((additionalOptions.fieldEquals as string) || '').trim();
		if (!fieldName && !fieldEquals) return undefined;
		return {
			...(fieldName ? { path: fieldName } : {}),
			...(fieldEquals ? { equals: fieldEquals } : {}),
		};
	}

	return undefined;
}

function resolveSubscriptionName(context: IHookFunctions): string {
	const additionalOptions = context.getNodeParameter('additionalOptions', {}) as IDataObject;
	const customName = ((additionalOptions.subscriptionName as string) || '').trim();
	if (customName) return customName;
	const workflowName = context.getWorkflow()?.name?.trim();
	return workflowName || 'n8n Trigger';
}

export class StateRelayTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Lula State Relay Trigger',
		name: 'stateRelayTrigger',
		icon: { light: 'file:stateRelayTrigger.svg', dark: 'file:stateRelayTrigger.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when a document is created or updated in State Relay',
		defaults: {
			name: 'Lula State Relay Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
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
						name: 'Field Changed',
						value: 'field.changed',
						description: 'Triggers when any field other than status changes',
					},
					{
						name: 'Status Changed',
						value: 'status.changed',
						description: 'Triggers only when the document status field changes',
					},
				],
				default: 'document.updated',
			},
			{
				displayName: 'Listen To',
				name: 'scope',
				type: 'options',
				required: true,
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
			{
				displayName: 'Additional Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Field Name',
						name: 'fieldName',
						type: 'string',
						default: '',
						placeholder: 'e.g. assignee (leave empty for any)',
						description: 'Optional. Only trigger when this specific top-level field changes.',
						displayOptions: {
							show: {
								'/event': ['field.changed'],
							},
						},
					},
					{
						displayName: 'From Status',
						name: 'fromStatus',
						type: 'string',
						default: '',
						placeholder: 'e.g. pending (leave empty for any)',
						description: 'Optional. Only trigger when the previous status matches this value.',
						displayOptions: {
							show: {
								'/event': ['status.changed'],
							},
						},
					},
					{
						displayName: 'New Value Equals',
						name: 'fieldEquals',
						type: 'string',
						default: '',
						placeholder: 'e.g. billing (leave empty for any)',
						description: 'Optional. Only trigger when the field value matches this exact string.',
						displayOptions: {
							show: {
								'/event': ['field.changed'],
							},
						},
					},
					{
						displayName: 'Subscription Name',
						name: 'subscriptionName',
						type: 'string',
						default: '',
						placeholder: 'Leave empty to use workflow name',
						description:
							'Friendly label shown in the State Relay dashboard for this webhook subscription',
					},
					{
						displayName: 'To Status',
						name: 'toStatus',
						type: 'string',
						default: '',
						placeholder: 'e.g. paid (leave empty for any)',
						description: 'Optional. Only trigger when the new status matches this value.',
						displayOptions: {
							show: {
								'/event': ['status.changed'],
							},
						},
					},
				],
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
				const currentFiltersKey = JSON.stringify(resolveFilters(this, event) ?? {});
				const currentName = resolveSubscriptionName(this);

				const urlChanged = webhookData.webhookUrl !== currentUrl;
				const scopeChanged = webhookData.scopeTarget !== currentScopeTarget;
				const eventsChanged = webhookData.eventsKey !== currentEventsKey;
				const filtersChanged = (webhookData.filtersKey ?? '{}') !== currentFiltersKey;
				const nameChanged = (webhookData.subscriptionName ?? '') !== currentName;

				if (urlChanged || scopeChanged || eventsChanged || filtersChanged || nameChanged) {
					const credentials = await this.getCredentials('stateRelayApi');
					const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

					try {
						await this.helpers.httpRequestWithAuthentication.call(this, 'stateRelayApi', {
							method: 'DELETE',
							url: `${baseUrl}/v1/webhooks/${encodeURIComponent(webhookId)}`,
							json: true,
						});
					} catch (error) {
						this.logger.warn('Failed to delete stale webhook before recreating', {
							webhookId,
							error,
						});
					}

					delete webhookData.webhookId;
					delete webhookData.webhookUrl;
					delete webhookData.scopeTarget;
					delete webhookData.eventsKey;
					delete webhookData.filtersKey;
					delete webhookData.subscriptionName;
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
				const filters = resolveFilters(this, event);
				const subscriptionName = resolveSubscriptionName(this);

				const credentials = await this.getCredentials('stateRelayApi');
				const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

				const body: IDataObject = {
					name: subscriptionName,
					target_url: webhookUrl,
					events,
				};

				if (filters) {
					body.filters = filters as unknown as IDataObject;
				}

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
				webhookData.filtersKey = JSON.stringify(filters ?? {});
				webhookData.subscriptionName = subscriptionName;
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
				} catch (error) {
					this.logger.warn('Failed to delete webhook during workflow deactivation', {
						webhookId,
						error,
					});
				}

				delete webhookData.webhookId;
				delete webhookData.webhookUrl;
				delete webhookData.scopeTarget;
				delete webhookData.eventsKey;
				delete webhookData.filtersKey;
				delete webhookData.subscriptionName;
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
					deliveryId: body.delivery_id,
					path: body.path ?? '*',
					from: body.from ?? null,
					to: body.to ?? null,
					patch: body.patch ?? {},
					data: body.snapshot ?? body.to ?? {},
					occurredAt: body.occurred_at,
				}),
			],
		};
	}
}