import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class StateRelayApi implements ICredentialType {
	name = 'stateRelayApi';
	displayName = 'Lula State Relay API';
	icon: Icon = {
		light: 'file:../nodes/StateRelay/staterelay.svg',
		dark: 'file:../nodes/StateRelay/staterelay.dark.svg',
	};
	documentationUrl = 'https://lulastaterelay.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. sr_live_xxxxxxxxxxxx',
			description: 'API key generated in your State Relay dashboard',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.lulastaterelay.com',
			required: true,
			placeholder: 'e.g. https://api.lulastaterelay.com',
			description: 'Base URL of the State Relay API',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/health',
			method: 'GET',
		},
	};
}