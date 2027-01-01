import { afterEach, describe, it, expect, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { mount } from '@vue/test-utils';
import EscalatedLayout from '../../src/components/EscalatedLayout.vue';
import { clearToasts } from '../../src/composables/useAgentToasts';

/** Messages the backend flashes ("Settings saved.") outside the agent panel. */
const usePage = vi.fn();
const fire = (name, visit) => document.dispatchEvent(new window.CustomEvent(`inertia:${name}`, { detail: { visit } }));

vi.mock('@inertiajs/vue3', () => ({
    usePage: (...args) => usePage(...args),
    Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
    router: { visit: vi.fn(), on: () => () => {} },
}));

vi.mock('../../src/composables/usePluginExtensions', () => ({
    usePluginExtensions: () => ({ menuItems: { value: [] } }),
}));

vi.mock('../../src/embed/frameBridge', () => ({ startFrameBridge: () => () => {} }));

const HostLayout = { template: '<div data-testid="host-layout"><slot name="header" /><slot /></div>' };
const AgentShellStub = { name: 'AgentShell', template: '<div data-testid="esc-agent-shell"><slot /></div>' };

let page;
let wrapper;
function render(url, flash, { escalated = {}, provide = {} } = {}) {
    page = reactive({ url, props: { escalated: { prefix: 'support', is_admin: true, ...escalated }, flash } });
    usePage.mockReturnValue(page);
    wrapper = mount(EscalatedLayout, {
        props: { title: 'Settings' },
        slots: { default: '<p>Page body</p>' },
        global: { provide, stubs: { AgentShell: AgentShellStub } },
    });
}
const toasts = () => wrapper.findAll('[data-testid="esc-toast"]').map((el) => [el.attributes('data-tone'), el.text()]);

afterEach(() => {
    wrapper.unmount();
    clearToasts();
});

describe('EscalatedLayout: messages from the backend', () => {
    for (const [name, url, options] of [
        ['admin pages', '/support/admin/settings'],
        [
            'admin pages embedded without a host layout',
            '/support/admin/tags',
            { escalated: { embed: { enabled: true } } },
        ],
        ['customer and guest pages', '/support/tickets/ESC-1'],
    ]) {
        it(`shows them on ${name}`, async () => {
            render(url, { success: 'Saved.' }, options);
            await nextTick();
            expect(toasts()).toEqual([['success', 'Saved.']]);

            page.props = { ...page.props, flash: { error: 'That did not work.' } };
            await nextTick();
            await nextTick();
            expect(toasts()).toContainEqual(['error', 'That did not work.']);
        });
    }

    it('shows a message once when a partial reload keeps it, and again when a visit repeats it', async () => {
        render('/support/admin/settings', { success: 'Saved.' });
        await nextTick();

        clearToasts();
        const reload = { only: ['savedViews'] };
        fire('start', reload);
        page.props = { ...page.props, savedViews: [] };
        await nextTick();
        await nextTick();
        fire('finish', reload);
        expect(toasts()).toHaveLength(0);

        const save = { only: [] };
        fire('start', save);
        page.props = { ...page.props };
        await nextTick();
        await nextTick();
        fire('finish', save);
        await nextTick();
        expect(toasts()).toHaveLength(1);
    });

    it('tells a partial reload that ends during another visit from that visit', async () => {
        render('/support/admin/settings', { success: 'Saved.' });
        await nextTick();
        clearToasts();

        const save = { only: [] };
        const reload = { only: ['savedViews'] };
        fire('start', save);
        fire('start', reload);
        page.props = { ...page.props, savedViews: [] };
        await nextTick();
        fire('finish', reload);
        await nextTick();
        expect(toasts()).toHaveLength(0);

        page.props = { ...page.props };
        await nextTick();
        fire('finish', save);
        await nextTick();
        expect(toasts()).toHaveLength(1);
    });

    it('leaves them to a host layout and to the agent shell', async () => {
        render('/support/tickets', { success: 'Saved.' }, { provide: { 'escalated-layout': HostLayout } });
        await nextTick();
        expect(wrapper.find('[data-testid="host-layout"]').exists()).toBe(true);
        expect(toasts()).toEqual([]);
        wrapper.unmount();

        render('/support/agent/tickets', { success: 'Saved.' });
        await nextTick();
        expect(toasts()).toEqual([]);
    });
});
