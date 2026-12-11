import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import ConnectAiAssistant from '../../src/pages/Agent/ConnectAiAssistant.vue';
import { setLocale } from '../../src/composables/useI18n';

vi.mock('@inertiajs/vue3', () => ({
    router: { delete: vi.fn(), post: vi.fn() },
    usePage: () => ({ url: '/support/agent/ai-assistants', props: { escalated: { prefix: 'support' } } }),
    Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
}));

const NOW = new Date('2026-12-09T12:00:00Z').getTime();
const ago = (ms) => new Date(NOW - ms).toISOString();
const MCP_URL = 'https://help.example.com/support/api/v1/mcp';
const TOKEN = 'a'.repeat(64);

const tokens = [
    {
        id: 3,
        name: 'Claude Code on my laptop',
        created_at: ago(5 * 86400000),
        last_used_at: ago(2 * 3600000),
        expires_at: null,
    },
    { id: 4, name: 'Cursor', created_at: ago(86400000), last_used_at: null, expires_at: null },
];

const mountPage = (overrides = {}) =>
    mount(ConnectAiAssistant, {
        props: {
            mcp_url: MCP_URL,
            tokens,
            create_url: '/support/agent/ai-assistants/tokens',
            revoke_url_template: '/support/agent/ai-assistants/tokens/__ID__',
            settings: { allow_customer_replies: false, allow_ticket_updates: true },
            ...overrides,
        },
        global: { stubs: { EscalatedLayout: { template: '<div><slot /></div>' } } },
    });

const jsonResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

let fetchMock;
let clipboard;

beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(globalThis.navigator, 'clipboard', { value: clipboard, configurable: true });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    setLocale('en');
});

async function createConnection(wrapper, name = 'Laptop') {
    fetchMock.mockResolvedValueOnce(
        jsonResponse(201, {
            token: { id: 9, name, created_at: ago(0), last_used_at: null, expires_at: null },
            plain_text_token: TOKEN,
            mcp_url: MCP_URL,
        }),
    );
    await wrapper.get('[data-testid="mcp-name"]').setValue(name);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
}

describe('Agent/ConnectAiAssistant', () => {
    it("lists the agent's connections with when each was last used", () => {
        const rows = mountPage().findAll('[data-testid="mcp-connection"]');
        expect(rows).toHaveLength(2);
        expect(rows[0].text()).toContain('Claude Code on my laptop');
        expect(rows[0].text()).toContain('2 hours ago');
        expect(rows[1].text()).toContain('Never used');
    });

    it('shows an empty state without connections', () => {
        expect(mountPage({ tokens: [] }).text()).toContain('No assistants connected.');
    });

    it("says what an assistant may do under the admin's settings", () => {
        const off = mountPage().get('[data-testid="mcp-abilities"]').text();
        expect(off).toContain('It cannot reply to customers');
        expect(off).toContain('Change status and priority');
        expect(off).toContain('text meant to steer an AI');

        const on = mountPage({ settings: { allow_customer_replies: true, allow_ticket_updates: false } })
            .get('[data-testid="mcp-abilities"]')
            .text();
        expect(on).toContain('Reply to customers in your name');
        expect(on).toContain('It cannot change tickets');
    });

    it('shows the instructions with a placeholder token before a connection is created', () => {
        const wrapper = mountPage();
        expect(wrapper.find('[data-testid="mcp-placeholder-note"]').exists()).toBe(true);
        const prompt = wrapper.get('[data-testid="mcp-claude-code-prompt"]').text();
        expect(prompt).toContain(`claude mcp add --transport http escalated ${MCP_URL}`);
        expect(prompt).toContain('Authorization: Bearer YOUR_TOKEN');
    });

    it('creates a connection, shows its token once and fills it into every tab', async () => {
        const wrapper = mountPage();
        await createConnection(wrapper, 'Laptop');

        expect(fetchMock).toHaveBeenCalledWith(
            '/support/agent/ai-assistants/tokens',
            expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: 'Laptop' }) }),
        );
        expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBe('application/json');
        expect(wrapper.get('[data-testid="mcp-created-token"]').text()).toBe(TOKEN);
        expect(wrapper.get('[data-testid="mcp-created-url"]').text()).toBe(MCP_URL);
        expect(wrapper.text()).toContain('You will not see it again.');
        expect(wrapper.find('[data-testid="mcp-placeholder-note"]').exists()).toBe(false);
        expect(wrapper.findAll('[data-testid="mcp-connection"]')[0].text()).toContain('Laptop');

        // 1. Paste into Claude Code
        const prompt = wrapper.get('[data-testid="mcp-claude-code-prompt"]').text();
        expect(prompt).toContain(
            `claude mcp add --transport http escalated ${MCP_URL} --header "Authorization: Bearer ${TOKEN}"`,
        );
        expect(prompt).toContain('list_tickets');

        // 2. Claude Desktop
        await wrapper.get('[data-testid="mcp-tab-claude_desktop"]').trigger('click');
        const desktop = JSON.parse(wrapper.get('[data-testid="mcp-claude-desktop-config"]').text());
        expect(desktop.mcpServers.escalated).toEqual({
            command: 'npx',
            args: ['-y', 'mcp-remote', MCP_URL, '--header', `Authorization:Bearer ${TOKEN}`],
        });

        // 3. Cursor, VS Code and others
        await wrapper.get('[data-testid="mcp-tab-other"]').trigger('click');
        expect(JSON.parse(wrapper.get('[data-testid="mcp-cursor-config"]').text()).mcpServers.escalated).toEqual({
            url: MCP_URL,
            headers: { Authorization: `Bearer ${TOKEN}` },
        });
        expect(JSON.parse(wrapper.get('[data-testid="mcp-vscode-config"]').text()).servers.escalated).toEqual({
            type: 'http',
            url: MCP_URL,
            headers: { Authorization: `Bearer ${TOKEN}` },
        });

        // 4. Web connectors
        await wrapper.get('[data-testid="mcp-tab-web"]').trigger('click');
        expect(wrapper.get('[data-testid="mcp-web-help"]').text()).toContain('OAuth');
    });

    it('copies the token and each snippet', async () => {
        const wrapper = mountPage();
        await createConnection(wrapper);

        const tokenRow = wrapper.get('[data-testid="mcp-created-token"]').element.parentElement;
        tokenRow.querySelector('button').click();
        await flushPromises();
        expect(clipboard.writeText).toHaveBeenLastCalledWith(TOKEN);
        expect(tokenRow.querySelector('button').textContent.trim()).toBe('Copied');

        const promptCopy = wrapper.get('[data-testid="mcp-claude-code-prompt"]').element.nextElementSibling;
        promptCopy.click();
        await flushPromises();
        expect(clipboard.writeText).toHaveBeenLastCalledWith(expect.stringContaining(`Bearer ${TOKEN}`));
    });

    it('says so when copying fails', async () => {
        clipboard.writeText.mockRejectedValueOnce(new Error('denied'));
        const wrapper = mountPage();
        wrapper.get('[data-testid="mcp-claude-code-prompt"]').element.nextElementSibling.click();
        await flushPromises();
        expect(wrapper.text()).toContain('Could not copy.');
    });

    it("shows the server's message when a connection cannot be created", async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(422, { message: 'Invalid', errors: { name: ['The name field is required.'] } }),
        );
        const wrapper = mountPage();
        await wrapper.get('[data-testid="mcp-name"]').setValue('x');
        await wrapper.get('form').trigger('submit');
        await flushPromises();
        expect(wrapper.get('[role="alert"]').text()).toBe('The name field is required.');
        expect(wrapper.find('[data-testid="mcp-created"]').exists()).toBe(false);
    });

    it('does not post an empty name', async () => {
        const wrapper = mountPage();
        await wrapper.get('[data-testid="mcp-name"]').setValue('   ');
        await wrapper.get('form').trigger('submit');
        expect(fetchMock).not.toHaveBeenCalled();
        expect(wrapper.get('[data-testid="mcp-create"]').attributes('disabled')).toBeDefined();
    });

    it('revokes a connection after confirmation', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, { message: 'Token revoked.' }));
        const wrapper = mountPage();
        const row = () => wrapper.findAll('[data-testid="mcp-connection"]')[0];
        const click = (label) =>
            row()
                .findAll('button')
                .find((b) => b.text() === label)
                .trigger('click');

        await click('Revoke');
        expect(row().text()).toContain('Revoke this connection?');
        await click('Yes, revoke');
        await flushPromises();

        expect(fetchMock).toHaveBeenCalledWith(
            '/support/agent/ai-assistants/tokens/3',
            expect.objectContaining({ method: 'DELETE' }),
        );
        expect(wrapper.findAll('[data-testid="mcp-connection"]')).toHaveLength(1);
        expect(wrapper.text()).not.toContain('Claude Code on my laptop');
    });

    it('switches tabs with the arrow keys', async () => {
        const wrapper = mountPage();
        await wrapper.get('[data-testid="mcp-tab-claude_code"]').trigger('keydown', { key: 'ArrowRight' });
        expect(wrapper.get('[data-testid="mcp-tab-claude_desktop"]').attributes('aria-selected')).toBe('true');
        await wrapper.get('[data-testid="mcp-tab-claude_desktop"]').trigger('keydown', { key: 'ArrowLeft' });
        await wrapper.get('[data-testid="mcp-tab-claude_code"]').trigger('keydown', { key: 'ArrowLeft' });
        expect(wrapper.get('[data-testid="mcp-tab-web"]').attributes('aria-selected')).toBe('true');
    });
});
