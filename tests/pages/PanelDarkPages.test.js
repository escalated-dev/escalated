import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';

let url;

vi.mock('@inertiajs/vue3', () => ({
    usePage: () => ({ url, props: { escalated: { prefix: 'support' } } }),
    useForm: (data) => ({ ...data, errors: {}, processing: false, post: vi.fn(), reset: vi.fn() }),
    router: { on: vi.fn(), visit: vi.fn(), post: vi.fn(), delete: vi.fn() },
    Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
}));

import Dashboard from '../../src/pages/Agent/Dashboard.vue';
import ApiTokens from '../../src/pages/Admin/ApiTokens/Index.vue';

const ticket = {
    id: 1,
    reference: 'ESC-1',
    subject: 'Printer',
    status: 'open',
    priority: 'high',
    requester: { name: 'Sam' },
};

// The layout is a child of the page, as in the app, and provides nothing here:
// the page has to know the mode by itself.
function render(component, at, mode, props) {
    url = at;
    return mount(component, {
        props,
        global: {
            provide: { 'escalated-panel': { mode } },
            stubs: { EscalatedLayout: { template: '<main><slot /></main>' }, PluginSlot: true },
            mocks: { $t: (key) => key, route: () => '#' },
        },
    });
}

describe('pages drawn inside the panel', () => {
    it.each([
        ['dark', 'text-neutral-200', 'text-gray-900'],
        ['light', 'text-gray-900', 'text-neutral-200'],
    ])('draws the agent dashboard for a %s panel', (mode, used, unused) => {
        const wrapper = render(Dashboard, '/support/agent', mode, { stats: {}, recentTickets: [ticket] });
        const heading = wrapper.findAll('h2').find((h) => h.text() === 'Recent Tickets');
        expect(heading.classes()).toContain(used);
        expect(heading.classes()).not.toContain(unused);
    });

    it('draws the API tokens page differently for a dark and a light panel', () => {
        const props = { tokens: [], users: [], abilities: [] };
        const dark = render(ApiTokens, '/support/admin/api-tokens', 'dark', props).html();
        const light = render(ApiTokens, '/support/admin/api-tokens', 'light', props).html();
        expect(light).toContain('text-gray-900');
        expect(dark).not.toContain('text-gray-900');
    });
});
