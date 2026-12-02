import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';

export class StateRelayTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'State Relay Trigger',
		name: 'stateRelayTrigger',
		icon: 'file:staterelay.svg',
		group: ['trigger'],
		version: 1,
		description: 'Starts the workflow when a document is updated in State Relay',
		defaults: {
			name: 'State Relay Trigger',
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
						name: 'Document Updated',
						value: 'document.updated',
						description: 'Triggers whenever a document is created or updated',
					},
				],
				default: 'document.updated',
			},
			{
				displayName: 'Document ID',
				name: 'documentId',
				type: 'string',
				default: '',
				placeholder: 'e.g. order1001',
				description: 'Optional document ID to watch. Leave empty to receive updates for all documents.',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				return Boolean(webhookData.webhookId);
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				const documentId = (this.getNodeParameter('documentId') as string).trim() || '*';
				const credentials = await this.getCredentials('stateRelayApi');
				const baseUrl = String(credentials.baseUrl).replace(/\/+$/, '');

				const options: IHttpRequestOptions = {
					method: 'POST',
					url: `${baseUrl}/v1/webhooks`,
					body: {
						document_id: documentId,
						target_url: webhookUrl,
						events: ['document.created', 'document.patched', 'field.changed', 'status.changed'],
					},
					json: true,
				};

				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					'stateRelayApi',
					options,
				)) as IDataObject;

				const webhookData = this.getWorkflowStaticData('node');
				webhookData.webhookId = response.webhook_id;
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
					return false;
				}

				delete webhookData.webhookId;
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
					version: body.version,
					eventId: body.event_id,
					data: body.snapshot ?? body.to ?? {},
					occurredAt: body.occurred_at,
				}),
			],
		};
	}
}