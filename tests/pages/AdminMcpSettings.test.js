import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import McpSettings from '../../src/pages/Admin/Settings/Mcp.vue';

const forms = [];

vi.mock('@inertiajs/vue3', () => ({
    useForm: (data) => {
        const form = reactive({
            ...data,
            errors: {},
            hasErrors: false,
            processing: false,
            recentlySuccessful: false,
            post: vi.fn(),
        });
        forms.push(form);
        return form;
    },
    usePage: () => ({ url: '/support/admin/settings/mcp', props: { escalated: { prefix: 'support' } } }),
    Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
}));

const mountPage = (props = {}) =>
    mount(McpSettings, {
        props: {
            settings: { mcp_enabled: false, mcp_allow_customer_replies: false, mcp_allow_ticket_updates: true },
            mcp_url: 'https://help.example.com/support/api/v1/mcp',
            connect_url: 'https://help.example.com/support/agent/ai-assistants',
            update_url: '/support/admin/settings/mcp',
            ...props,
        },
        global: {
            stubs: { EscalatedLayout: { template: '<div><slot /></div>' } },
            mocks: { route: (name) => (name === 'escalated.admin.settings' ? '/named/admin/settings' : '#') },
        },
    });

beforeEach(() => {
    forms.length = 0;
});

describe('Admin/Settings/Mcp', () => {
    it('shows the three settings with their values and the endpoint', () => {
        const wrapper = mountPage();
        expect(wrapper.get('[data-testid="mcp-setting-mcp_enabled"]').element.checked).toBe(false);
        expect(wrapper.get('[data-testid="mcp-setting-mcp_allow_customer_replies"]').element.checked).toBe(false);
        expect(wrapper.get('[data-testid="mcp-setting-mcp_allow_ticket_updates"]').element.checked).toBe(true);
        expect(wrapper.get('[data-testid="mcp-admin-url"]').text()).toBe('https://help.example.com/support/api/v1/mcp');
        expect(wrapper.text()).toContain('Allow agents to connect AI assistants');
        expect(wrapper.text()).toContain('Ticket text can contain instructions written to mislead an AI');
    });

    it("links the agents' page only while MCP is on", () => {
        expect(mountPage().text()).not.toContain('Open the AI assistants page');
        const on = mountPage({
            settings: { mcp_enabled: true, mcp_allow_customer_replies: false, mcp_allow_ticket_updates: true },
        });
        const link = on.findAll('a').find((a) => a.text() === 'Open the AI assistants page');
        expect(link.attributes('href')).toBe('https://help.example.com/support/agent/ai-assistants');
    });

    it('posts the three booleans to the update URL', async () => {
        const wrapper = mountPage();
        await wrapper.get('[data-testid="mcp-setting-mcp_enabled"]').setValue(true);
        await wrapper.get('[data-testid="mcp-setting-mcp_allow_customer_replies"]').setValue(true);
        await wrapper.get('form').trigger('submit');

        const form = forms[0];
        expect(form.mcp_enabled).toBe(true);
        expect(form.mcp_allow_customer_replies).toBe(true);
        expect(form.mcp_allow_ticket_updates).toBe(true);
        expect(form.post).toHaveBeenCalledWith('/support/admin/settings/mcp', { preserveScroll: true });
    });

    it('links back to the settings page even when the host has no escalated.admin.settings route', () => {
        const wrapper = mount(McpSettings, {
            props: {
                settings: { mcp_enabled: false, mcp_allow_customer_replies: false, mcp_allow_ticket_updates: true },
                mcp_url: 'https://help.example.com/support/api/v1/mcp',
                update_url: '/support/admin/settings/mcp',
            },
            global: {
                stubs: { EscalatedLayout: { template: '<div><slot /></div>' } },
                mocks: {
                    route: () => {
                        throw new Error("Ziggy error: route 'escalated.admin.settings' is not in the route list.");
                    },
                },
            },
        });
        expect(wrapper.get('[data-testid="mcp-admin-back"]').attributes('href')).toBe('/support/admin/settings');
    });

    it('uses the named settings route when the host has it', () => {
        expect(mountPage().get('[data-testid="mcp-admin-back"]').attributes('href')).toBe('/named/admin/settings');
    });

    it('defaults to off, except ticket updates, when the backend sends no settings', () => {
        const wrapper = mountPage({ settings: {} });
        expect(wrapper.get('[data-testid="mcp-setting-mcp_enabled"]').element.checked).toBe(false);
        expect(wrapper.get('[data-testid="mcp-setting-mcp_allow_customer_replies"]').element.checked).toBe(false);
        expect(wrapper.get('[data-testid="mcp-setting-mcp_allow_ticket_updates"]').element.checked).toBe(true);
    });
});
