import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, config, flushPromises } from '@vue/test-utils';
import TicketShow from '../../src/pages/Agent/TicketShow.vue';
import ChatActionBar from '../../src/components/ChatActionBar.vue';
import ChatComposer from '../../src/components/ChatComposer.vue';
import { keptDrafts } from '../../src/components/ChatComposerBox.vue';
import ChatThread from '../../src/components/ChatThread.vue';
import { clearToasts, useAgentToasts } from '../../src/composables/useAgentToasts';

/**
 * The agent ticket view runs a live chat through the backend's chat routes
 * by name: the agent routes (`escalated.agent.chat.*`, escalated-laravel),
 * then the admin ones for an admin, never the visitor's widget routes. It
 * reads the `chat.message` / `chat.typing` broadcasts in the shape
 * escalated-laravel sends them.
 */
const pageProps = { escalated: { prefix: 'support' }, auth: { user: { id: 1, name: 'Agent Ada' } } };

vi.mock('@inertiajs/vue3', () => {
    const form = () => ({ post: vi.fn(), processing: false, errors: {} });
    return {
        useForm: vi.fn(form),
        usePage: vi.fn(() => ({ props: pageProps })),
        router: { post: vi.fn(), reload: vi.fn(), visit: vi.fn() },
        Link: { template: '<a><slot /></a>' },
        Head: { render: () => null },
    };
});

const chatCallbacks = { current: null };
vi.mock('../../src/composables/useChat', () => ({
    useChat: () => ({
        subscribeToChat: (sessionId, callbacks) => {
            chatCallbacks.current = callbacks;
            return () => {};
        },
    }),
}));

vi.mock('../../src/composables/useRealtime', () => ({
    useRealtime: () => ({ echoAvailable: { value: false }, subscribeToTicket: () => () => {} }),
}));

const ticket = {
    id: 11,
    reference: 'ESC-00011',
    subject: 'Live chat',
    channel: 'chat',
    status: 'live',
    chat_session_id: 42,
    guest_name: 'Visitor Vera',
    chat_messages: [],
    replies: [],
    tags: [],
    attachments: [],
    activities: [],
};

const allRoutes = (name, params) => `/${name}/${params ?? ''}`;

/** A route() helper that knows only the names given, throwing for the rest as Ziggy does. */
function routesExcept(...missing) {
    return vi.fn((name, params) => {
        if (missing.some((m) => (m.endsWith('*') ? name.startsWith(m.slice(0, -1)) : name === m))) {
            throw new Error(`no route ${name}`);
        }
        return allRoutes(name, params);
    });
}

function mountPage(routeImpl, ticketOverrides = {}) {
    vi.stubGlobal('route', routeImpl);
    // The bar now sits in TicketDetailPane's header, so the page is mounted
    // for real with the layout and the heavier children stubbed.
    return mount(TicketShow, {
        props: {
            ticket: { ...ticket, ...ticketOverrides },
            departments: [{ id: 5, name: 'Billing' }],
            tags: [],
            cannedResponses: [],
        },
        global: {
            mocks: { route: routeImpl },
            stubs: {
                EscalatedLayout: { template: '<div><slot /></div>' },
                ChatActionBar: true,
                ChatThread: true,
                PresenceIndicator: true,
                KnowledgePanel: true,
            },
        },
    });
}

let fetchMock;
beforeEach(() => {
    // The page body sits in EscalatedLayout's default slot; render it.
    config.global.renderStubDefaultSlot = true;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    pageProps.escalated = { prefix: 'support' };
    chatCallbacks.current = null;
    clearToasts();
    keptDrafts.clear();
    fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ reply_id: 900 }) }));
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    config.global.renderStubDefaultSlot = false;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('Agent/TicketShow chat routes', () => {
    it('uses the agent chat routes for end, transfer and typing', () => {
        const wrapper = mountPage(vi.fn(allRoutes));

        const bar = wrapper.findComponent(ChatActionBar);
        expect(bar.props('endEndpoint')).toBe('/escalated.agent.chat.end/42');
        expect(bar.props('transferEndpoint')).toBe('/escalated.agent.chat.transfer/42');
        expect(wrapper.findComponent(ChatComposer).props('typingEndpoint')).toBe('/escalated.agent.chat.typing/42');
    });

    it('falls back to the admin chat routes for an admin on a host without agent ones', () => {
        pageProps.escalated = { prefix: 'support', is_admin: true };
        const wrapper = mountPage(routesExcept('escalated.agent.chat.*'));

        expect(wrapper.findComponent(ChatActionBar).props('endEndpoint')).toBe('/escalated.admin.chat.end/42');
        expect(wrapper.findComponent(ChatActionBar).props('transferEndpoint')).toBe(
            '/escalated.admin.chat.transfer/42',
        );
        expect(wrapper.findComponent(ChatComposer).props('typingEndpoint')).toBe('/escalated.admin.chat.typing/42');
    });

    it('gives an agent who is not an admin no admin route', () => {
        const wrapper = mountPage(routesExcept('escalated.agent.chat.*'));

        expect(wrapper.findComponent(ChatActionBar).props('endEndpoint')).toBe('');
        expect(wrapper.findComponent(ChatActionBar).props('transferEndpoint')).toBe('');
    });

    it("treats a shim's '#' placeholder for an unknown route as no endpoint", () => {
        pageProps.escalated = { prefix: 'support', is_admin: true };
        const route = vi.fn((name, params) => (name.includes('.chat.') ? '#' : allRoutes(name, params)));
        const wrapper = mountPage(route);

        expect(wrapper.findComponent(ChatActionBar).props('endEndpoint')).toBe('');
        expect(wrapper.findComponent(ChatActionBar).props('transferEndpoint')).toBe('');
    });

    it("never posts typing to the visitor's widget route", () => {
        const wrapper = mountPage(routesExcept('escalated.agent.chat.*', 'escalated.admin.chat.*'));

        const composer = wrapper.findComponent(ChatComposer);
        expect(composer.props('typingEndpoint')).toBe('');
        expect(composer.props('sendEndpoint')).toBe('');
        expect(composer.props('allowAttachments')).toBe(false);
    });
});

describe('Agent/TicketShow chat messages', () => {
    it('keeps a note in the composer without showing a phantom message when no route exists', async () => {
        const wrapper = mountPage(routesExcept('escalated.agent.chat.*', 'escalated.agent.tickets.note'));
        const composer = wrapper.getComponent(ChatComposer);
        await composer.get('[aria-label="Internal note"]').trigger('click');
        const input = composer.get('textarea');
        await input.setValue('Internal follow-up');
        await input.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(input.element.value).toBe('Internal follow-up');
        expect(composer.find('[role="alert"]').exists()).toBe(true);
        expect(wrapper.getComponent(ChatThread).props('messages')).toHaveLength(0);
        expect(fetchMock).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    it('retains a rejected chat line for retry in the actual ticket composer', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));
        const composer = wrapper.getComponent(ChatComposer);
        const input = composer.get('textarea');
        await input.setValue('Please keep this draft');
        fetchMock.mockResolvedValueOnce({ ok: false, status: 422 });
        await input.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(input.element.value).toBe('Please keep this draft');
        expect(composer.get('[role="alert"]').text()).toContain('Message not sent');
        expect(wrapper.getComponent(ChatThread).props('messages')).toHaveLength(0);

        await input.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(input.element.value).toBe('');
        expect(composer.find('[role="alert"]').exists()).toBe(false);
        expect(wrapper.getComponent(ChatThread).props('messages')).toHaveLength(1);
        expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('chat.message/42'))).toHaveLength(2);
        wrapper.unmount();
    });

    it.each(['another chat', 'another page'])('reports a refused chat line after moving to %s', async (target) => {
        const wrapper = mountPage(vi.fn(allRoutes));
        const input = wrapper.getComponent(ChatComposer).get('textarea');
        // Typing posts too, so the answer held back is set up after it.
        await input.setValue('On its way');
        let refuse;
        fetchMock.mockImplementationOnce(() => new Promise((resolve) => (refuse = resolve)));
        await input.trigger('keydown', { key: 'Enter' });
        if (target === 'another chat') {
            await wrapper.setProps({ ticket: { ...ticket, id: 12, reference: 'ESC-00012', chat_session_id: 43 } });
        } else {
            wrapper.unmount();
        }
        refuse({ ok: false, status: 422 });
        await flushPromises();
        expect(useAgentToasts().toasts.value).toMatchObject([
            { message: 'Message not sent. Try again.', tone: 'error' },
        ]);
        if (target === 'another chat') {
            expect(wrapper.getComponent(ChatComposer).find('[role="alert"]').exists()).toBe(false);
            wrapper.unmount();
        }
    });

    it.each([
        ['this agent', () => ({ id: pageProps.auth.user.id, name: 'Ada' }), false],
        ['this agent, by a separate id', () => 'Ada', false, { author_id: 1 }],
        ['a colleague', () => ({ id: 99, name: 'Bo' }), true],
        ['someone the event does not identify', () => 'Ada', true],
    ])(
        'takes a line from the channel as delivered only from its sender (%s)',
        async (_, author, offered, more = {}) => {
            const wrapper = mountPage(vi.fn(allRoutes));
            const input = wrapper.getComponent(ChatComposer).get('textarea');
            await input.setValue('Delivered');
            let refuse;
            fetchMock.mockImplementationOnce(() => new Promise((resolve) => (refuse = resolve)));
            await input.trigger('keydown', { key: 'Enter' });
            chatCallbacks.current.onMessage({
                reply_id: 900,
                body: 'Delivered',
                author: author(),
                is_agent: true,
                ...more,
            });
            refuse({ ok: false, status: 504 });
            await flushPromises();
            expect(input.element.value).toBe(offered ? 'Delivered' : '');
            expect(wrapper.find('[role="alert"]').exists()).toBe(offered);
            expect(wrapper.getComponent(ChatThread).props('messages')).toMatchObject([{ id: 900, body: 'Delivered' }]);
            wrapper.unmount();
        },
    );

    it('matches a line from the channel by its reply id before its text', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));
        const input = wrapper.getComponent(ChatComposer).get('textarea');
        const settle = [];
        const author = { id: pageProps.auth.user.id, name: 'Ada' };
        const start = Date.now();
        for (const later of [5000, 10000]) {
            // Each line gets an id of its own from the clock.
            vi.spyOn(Date, 'now').mockReturnValue(start + later);
            await input.setValue('Hello?');
            fetchMock.mockImplementationOnce(() => new Promise((resolve) => settle.push(resolve)));
            await input.trigger('keydown', { key: 'Enter' });
        }
        settle[1]({ ok: true, json: async () => ({ reply_id: 900 }) });
        await flushPromises();
        chatCallbacks.current.onMessage({ reply_id: 900, body: 'Hello?', author, is_agent: true });
        settle[0]({ ok: false, status: 504 });
        await flushPromises();
        expect(wrapper.getComponent(ChatThread).props('messages')).toMatchObject([{ id: 900 }]);
        expect(input.element.value).toBe('Hello?');
        wrapper.unmount();
    });

    it('offers the refused one of two equal lines when the channel answers before either request', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));
        const input = wrapper.getComponent(ChatComposer).get('textarea');
        const settle = [];
        const start = Date.now();
        for (const later of [5000, 10000]) {
            vi.spyOn(Date, 'now').mockReturnValue(start + later);
            await input.setValue('Hello?');
            fetchMock.mockImplementationOnce(() => new Promise((resolve) => settle.push(resolve)));
            await input.trigger('keydown', { key: 'Enter' });
        }
        chatCallbacks.current.onMessage({
            reply_id: 900,
            body: 'Hello?',
            author: 'Ada',
            author_id: pageProps.auth.user.id,
            is_agent: true,
        });
        settle[1]({ ok: true, json: async () => ({ reply_id: 900 }) });
        await flushPromises();
        settle[0]({ ok: false, status: 504 });
        await flushPromises();
        const messages = wrapper.getComponent(ChatThread).props('messages');
        expect(messages).toHaveLength(1);
        expect(messages[0].id).toBe(900);
        expect(input.element.value).toBe('Hello?');
        wrapper.unmount();
    });

    it('shows both of two equal lines when the channel brought only the second', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));
        const input = wrapper.getComponent(ChatComposer).get('textarea');
        const settle = [];
        const start = Date.now();
        for (const later of [5000, 10000]) {
            vi.spyOn(Date, 'now').mockReturnValue(start + later);
            await input.setValue('Hello?');
            fetchMock.mockImplementationOnce(() => new Promise((resolve) => settle.push(resolve)));
            await input.trigger('keydown', { key: 'Enter' });
        }
        const author = { id: pageProps.auth.user.id, name: 'Ada' };
        chatCallbacks.current.onMessage({ reply_id: 901, body: 'Hello?', author, is_agent: true });
        settle[0]({ ok: true, json: async () => ({ reply_id: 900 }) });
        await flushPromises();
        settle[1]({ ok: true, json: async () => ({ reply_id: 901 }) });
        await flushPromises();
        const ids = wrapper
            .getComponent(ChatThread)
            .props('messages')
            .map((m) => m.id);
        expect(ids.sort()).toEqual([900, 901]);
        wrapper.unmount();
    });

    it('shows a line once when the host does not say who the agent is', async () => {
        const { user } = pageProps.auth;
        pageProps.auth.user = null;
        try {
            const wrapper = mountPage(vi.fn(allRoutes));
            const input = wrapper.getComponent(ChatComposer).get('textarea');
            await input.setValue('On its way');
            fetchMock.mockImplementationOnce(async () => ({ ok: true, json: async () => ({ reply_id: 901 }) }));
            await input.trigger('keydown', { key: 'Enter' });
            await flushPromises();
            chatCallbacks.current.onMessage({
                reply_id: 901,
                body: 'On its way',
                author: 'Ada',
                author_id: 7,
                is_agent: true,
            });
            await flushPromises();
            expect(wrapper.getComponent(ChatThread).props('messages')).toHaveLength(1);
            wrapper.unmount();
        } finally {
            pageProps.auth.user = user;
        }
    });

    it('keeps no unsent text when the host does not say who the agent is', async () => {
        const { user } = pageProps.auth;
        pageProps.auth.user = null;
        try {
            const input = () => wrapper.getComponent(ChatComposer).get('textarea');
            let wrapper = mountPage(vi.fn(allRoutes), { chat_session_id: null });
            await input().setValue('Whose is this?');
            await wrapper.setProps({
                ticket: { ...ticket, id: 12, reference: 'ESC-00012', chat_session_id: null },
            });
            expect(input().element.value).toBe('');
            wrapper.unmount();
            expect(keptDrafts.size).toBe(0);
            wrapper = mountPage(vi.fn(allRoutes), { chat_session_id: null });
            expect(input().element.value).toBe('');
            wrapper.unmount();
        } finally {
            pageProps.auth.user = user;
        }
    });

    it('keeps unsent text with its own account and agent', async () => {
        pageProps.escalated = { prefix: 'support', broadcasting: { channel_prefix: 'one' } };
        let wrapper = mountPage(vi.fn(allRoutes));
        await wrapper.getComponent(ChatComposer).get('textarea').setValue('For account one');
        wrapper.unmount();
        pageProps.escalated = { prefix: 'support', broadcasting: { channel_prefix: 'two' } };
        wrapper = mountPage(vi.fn(allRoutes));
        const composer = wrapper.getComponent(ChatComposer);
        expect(composer.get('textarea').element.value).toBe('');
        expect(composer.props('draftKey')).toBe(`two:${pageProps.auth.user.id}:ESC-00011`);
        wrapper.unmount();
    });

    it.each([null, ''])('keeps no draft for an agent without an id (%j)', (id) => {
        const user = pageProps.auth.user;
        pageProps.auth.user = { ...user, id };
        try {
            const wrapper = mountPage(vi.fn(allRoutes));
            expect(wrapper.getComponent(ChatComposer).props('draftKey')).toBe('');
            wrapper.unmount();
        } finally {
            pageProps.auth.user = user;
        }
    });

    it('keeps a refused line with its ticket when neither ticket has a chat session id', async () => {
        const wrapper = mountPage(vi.fn(allRoutes), { chat_session_id: null });
        const composer = () => wrapper.getComponent(ChatComposer);
        const input = () => composer().get('textarea');
        await input().setValue('For the first ticket');
        let refuse;
        fetchMock.mockImplementationOnce(() => new Promise((resolve) => (refuse = resolve)));
        await input().trigger('keydown', { key: 'Enter' });
        const second = { ...ticket, id: 12, reference: 'ESC-00012', chat_session_id: null };
        await wrapper.setProps({ ticket: second });
        refuse({ ok: false, status: 422 });
        await flushPromises();
        expect(input().element.value).toBe('');
        expect(composer().find('[role="alert"]').exists()).toBe(false);
        // A session that starts later does not change whose text this is.
        await input().setValue('For the second ticket');
        await wrapper.setProps({ ticket: { ...second, chat_session_id: 43 } });
        expect(input().element.value).toBe('For the second ticket');
        await wrapper.setProps({ ticket: { ...ticket, chat_session_id: null } });
        expect(input().element.value).toBe('For the first ticket');
        wrapper.unmount();
    });

    it('shows a chat.message broadcast in the shape the backend sends', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));

        chatCallbacks.current.onMessage({
            reply_id: 7,
            body: 'Hello, my order is late',
            author: 'Visitor Vera',
            is_agent: false,
            created_at: '2026-11-25T10:00:00Z',
        });
        await flushPromises();

        const messages = wrapper.findComponent(ChatThread).props('messages');
        expect(messages).toHaveLength(1);
        expect(messages[0]).toMatchObject({
            id: 7,
            body: 'Hello, my order is late',
            is_agent: false,
            author: { name: 'Visitor Vera' },
        });
    });

    it('ignores the same message twice', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));
        const event = { reply_id: 7, body: 'Hi', author: 'Vera', is_agent: false, created_at: '2026-11-25T10:00:00Z' };

        chatCallbacks.current.onMessage(event);
        chatCallbacks.current.onMessage(event);
        await flushPromises();

        expect(wrapper.findComponent(ChatThread).props('messages')).toHaveLength(1);
    });

    it('sends through the agent chat message route and shows the message once', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));

        wrapper.findComponent(ChatComposer).vm.$emit('send', { body: 'How can I help?', is_internal_note: false });
        await flushPromises();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('/escalated.agent.chat.message/42');
        expect(options.method).toBe('POST');
        expect(JSON.parse(options.body)).toEqual({ body: 'How can I help?', is_internal_note: false });

        // The agent's own message comes back on the channel.
        chatCallbacks.current.onMessage({
            reply_id: 900,
            body: 'How can I help?',
            author: 'Agent Ada',
            is_agent: true,
            created_at: '2026-11-25T10:00:05Z',
        });
        await flushPromises();

        const messages = wrapper.findComponent(ChatThread).props('messages');
        expect(messages).toHaveLength(1);
        expect(messages[0]).toMatchObject({ id: 900, body: 'How can I help?', is_agent: true, author: { id: 1 } });
    });

    it('sends through the ticket reply route on a host without a chat message route', async () => {
        const wrapper = mountPage(routesExcept('escalated.agent.chat.*', 'escalated.admin.chat.*'));

        wrapper.findComponent(ChatComposer).vm.$emit('send', { body: 'Hello', is_internal_note: false });
        await flushPromises();

        expect(fetchMock.mock.calls[0][0]).toBe('/escalated.agent.tickets.reply/ESC-00011');
    });

    it('sends a note through the note route on a host without a chat message route', async () => {
        const wrapper = mountPage(routesExcept('escalated.agent.chat.*', 'escalated.admin.chat.*'));

        wrapper.findComponent(ChatComposer).vm.$emit('send', { body: 'Refund pending', is_internal_note: true });
        await flushPromises();

        expect(fetchMock.mock.calls[0][0]).toBe('/escalated.agent.tickets.note/ESC-00011');
    });

    it('takes back a message the backend refused', async () => {
        fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) });
        const wrapper = mountPage(vi.fn(allRoutes));

        wrapper.findComponent(ChatComposer).vm.$emit('send', { body: 'Hello', is_internal_note: false });
        await flushPromises();

        expect(wrapper.findComponent(ChatThread).props('messages')).toHaveLength(0);
    });
});

describe('Agent/TicketShow chat typing', () => {
    it('names the visitor from the chat.typing payload', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));

        chatCallbacks.current.onTyping({ is_agent: false, user_name: 'Vera' });
        await flushPromises();

        expect(wrapper.findComponent(ChatThread).props('typingUser')).toBe('Vera');
    });

    it('falls back to the guest name when the backend sends none', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));

        chatCallbacks.current.onTyping({ is_agent: false, user_name: null });
        await flushPromises();

        expect(wrapper.findComponent(ChatThread).props('typingUser')).toBe('Visitor Vera');
    });

    it('does not show an agent typing as the visitor', async () => {
        const wrapper = mountPage(vi.fn(allRoutes));

        chatCallbacks.current.onTyping({ is_agent: true, user_name: 'Agent Ada' });
        await flushPromises();

        expect(wrapper.findComponent(ChatThread).props('typingUser')).toBe(null);
    });
});

describe('presence', () => {
    it("tells the presence indicator who the agent is, so it isn't listed as a viewer", () => {
        const wrapper = mountPage(routesExcept());

        expect(wrapper.findComponent({ name: 'PresenceIndicator' }).props('currentUserId')).toBe(1);
    });
});
