import ConnectAiAssistant from './ConnectAiAssistant.vue';
import { AgentFrame, agentUser, sharedEscalated } from '../../../.storybook/agentFixtures.js';

export default {
    title: 'Agent/Pages/Connect an AI assistant',
    component: ConnectAiAssistant,
    parameters: { layout: 'fullscreen' },
};

const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

const tokens = [
    { id: 3, name: 'Claude Code on my laptop', created_at: daysAgo(12), last_used_at: daysAgo(0.05), expires_at: null },
    { id: 4, name: 'Cursor', created_at: daysAgo(2), last_used_at: null, expires_at: null },
];

function render(mode, overrides = {}) {
    const url = '/support/agent/ai-assistants';
    const shared = {
        auth: { user: agentUser },
        escalated: { ...sharedEscalated, mcp_connect_url: url },
    };
    const props = {
        mcp_url: 'https://help.example.com/support/api/v1/mcp',
        tokens,
        create_url: '/support/agent/ai-assistants/tokens',
        revoke_url_template: '/support/agent/ai-assistants/tokens/__ID__',
        settings: { allow_customer_replies: false, allow_ticket_updates: true },
        ...overrides,
    };
    return () => ({
        components: { ConnectAiAssistant, AgentFrame },
        setup: () => ({ mode, shared, props, url }),
        template: `
            <AgentFrame :mode="mode" :url="url" :page-props="shared">
                <ConnectAiAssistant v-bind="props" />
            </AgentFrame>
        `,
    });
}

export const Dark = { render: render('dark') };
export const Light = { render: render('light') };
export const NoConnections = { render: render('dark', { tokens: [] }) };
export const RepliesAllowed = {
    render: render('light', { settings: { allow_customer_replies: true, allow_ticket_updates: true } }),
};
