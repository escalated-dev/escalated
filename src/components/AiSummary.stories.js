import { userEvent, within } from 'storybook/test';
import AiSummary from './AiSummary.vue';
import { AgentFrame, mockAgentApi } from '../../.storybook/agentFixtures.js';

export default {
    title: 'Agent/AI summary',
    component: AiSummary,
    parameters: { layout: 'fullscreen' },
};

function render(mode) {
    return () => ({
        components: { AiSummary, AgentFrame },
        setup: () => ({ mode }),
        template: `
            <AgentFrame :mode="mode">
                <div style="width:300px;margin:48px 24px;border:1px solid var(--esc-panel-border)">
                    <AiSummary url="/support/agent/tickets/ESC-1042/ai/summarize" />
                </div>
            </AgentFrame>
        `,
    });
}

const summarize = async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId('esc-ai-summarize'));
};

export const Dark = { render: render('dark'), loaders: [async () => mockAgentApi()] };
export const Light = { render: render('light'), loaders: [async () => mockAgentApi()] };
export const SummarizedDark = { render: render('dark'), loaders: [async () => mockAgentApi()], play: summarize };
