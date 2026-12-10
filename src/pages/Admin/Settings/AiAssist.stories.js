import { userEvent, within } from 'storybook/test';
import AiAssist from './AiAssist.vue';
import {
    AgentFrame,
    agentUser,
    aiConnections,
    aiUsage,
    mockAgentApi,
    sharedEscalated,
} from '../../../../.storybook/agentFixtures.js';

export default {
    title: 'Admin/Settings/AI assist',
    component: AiAssist,
    parameters: { layout: 'fullscreen' },
};

const settings = {
    ai_enabled: true,
    ai_default_connection_id: 1,
    ai_feature_suggest_reply: true,
    ai_feature_summarize: true,
    ai_feature_rewrite: true,
    ai_instructions: 'Write in a friendly, plain tone. Sign off with "The Northwind Support Team".',
    ai_include_internal_notes: false,
    ai_include_customer_email: false,
    ai_knowledge_base: true,
    ai_max_output_tokens: 800,
    ai_temperature: 0.3,
    ai_requests_per_minute: 10,
    ai_log_content: false,
};

function render(mode, props) {
    const shared = { auth: { user: agentUser }, escalated: { ...sharedEscalated, is_admin: true } };
    return () => ({
        components: { AiAssist, AgentFrame },
        setup: () => ({ mode, shared, props }),
        template: `
            <AgentFrame :mode="mode" url="/support/admin/settings/ai" :page-props="shared">
                <AiAssist v-bind="props" />
            </AgentFrame>
        `,
    });
}

const configured = {
    settings,
    connections: aiConnections,
    drivers: ['openai_compatible', 'anthropic'],
    usage: aiUsage,
};
const fresh = {
    settings: { ...settings, ai_enabled: false, ai_default_connection_id: null, ai_instructions: '' },
    connections: [],
    drivers: ['openai_compatible', 'anthropic'],
    usage: [],
};

export const Dark = { render: render('dark', configured), loaders: [async () => mockAgentApi()] };
export const Light = { render: render('light', configured), loaders: [async () => mockAgentApi()] };
export const NotSetUp = { render: render('dark', fresh), loaders: [async () => mockAgentApi()] };
export const AddConnection = {
    render: render('dark', fresh),
    loaders: [async () => mockAgentApi()],
    play: async ({ canvasElement }) => {
        const canvas = within(canvasElement);
        await userEvent.click(canvas.getByTestId('esc-ai-add-connection'));
        await userEvent.click(canvas.getByTestId('esc-ai-fetch-models'));
    },
};
