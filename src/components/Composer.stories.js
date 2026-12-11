import { userEvent, within } from 'storybook/test';
import Composer from './Composer.vue';
import { AgentFrame, cannedResponses, mockAgentApi } from '../../.storybook/agentFixtures.js';

export default {
    title: 'Agent/Composer',
    component: Composer,
    parameters: { layout: 'fullscreen' },
};

function render(mode, extra = {}) {
    const props = {
        replyAction: '#',
        noteAction: '#',
        statusAction: '#',
        cannedResponses,
        draftKey: '',
        recipient: { name: 'Sarah Chen', email: 'sarah@northwind.io' },
        ...extra,
    };
    return () => ({
        components: { Composer, AgentFrame },
        setup: () => ({ mode, props }),
        template: `
            <AgentFrame :mode="mode">
                <div style="max-width:720px;padding:48px 24px">
                    <Composer v-bind="props" />
                </div>
            </AgentFrame>
        `,
    });
}

export const Dark = { render: render('dark') };
export const Light = { render: render('light') };
export const InternalNoteDark = { render: render('dark', { mode: 'note' }) };
export const InternalNoteLight = { render: render('light', { mode: 'note' }) };
export const LightAgent = { render: render('dark', { notesOnly: true }) };

/** In use: focused, with the toolbar, the recipient and the draft controls. */
const inUse = async ({ canvasElement }) => {
    const input = within(canvasElement).getByTestId('esc-composer-input');
    await userEvent.click(input);
    await userEvent.type(input, 'Hi Sarah, the export is running again.');
};

export const InUseDark = { render: render('dark'), play: inUse };
export const InUseLight = { render: render('light'), play: inUse };
export const InternalNoteInUse = { render: render('light', { mode: 'note' }), play: inUse };

/** AI assist: Suggest reply and the Rewrite menu (answers come from the story mocks). */
const ai = {
    aiSuggestUrl: '/support/agent/tickets/ESC-1042/ai/suggest-reply',
    aiRewriteUrl: '/support/agent/ai/rewrite',
};
export const AiAssistDark = { render: render('dark', ai), loaders: [async () => mockAgentApi()] };
export const AiAssistLight = { render: render('light', ai), loaders: [async () => mockAgentApi()] };
export const AiAssistRewriteMenu = {
    render: render('dark', ai),
    loaders: [async () => mockAgentApi()],
    play: async ({ canvasElement }) => {
        const canvas = within(canvasElement);
        await userEvent.type(canvas.getByTestId('esc-composer-input'), 'hi sarah, export is fixed now');
        await userEvent.click(canvas.getByTestId('esc-composer-ai-rewrite'));
    },
};
