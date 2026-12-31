import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import Index from '../../src/pages/Admin/Import/Index.vue';
import Connect from '../../src/pages/Admin/Import/Connect.vue';
import Mapping from '../../src/pages/Admin/Import/Mapping.vue';
import Review from '../../src/pages/Admin/Import/Review.vue';
import Progress from '../../src/pages/Admin/Import/Progress.vue';

vi.mock('../../src/components/EscalatedLayout.vue', () => ({
    default: { props: ['title'], template: '<main data-testid="layout"><slot /></main>' },
}));

let wrapper;
afterEach(() => wrapper?.unmount());

function render(page, props) {
    vi.stubGlobal('route', (name) => `/${name}`);
    wrapper = mount(page, { props, global: { mocks: { route: globalThis.route } } });
}

describe('import pages', () => {
    // The layout carries the navigation and the backend's messages, such as
    // "Credentials expired. Please reconnect."
    for (const [name, page, props] of [
        ['Index', Index, { adapters: [], jobs: [] }],
        ['Connect', Connect, { platform: 'acme', display_name: 'Acme' }],
        ['Mapping', Mapping, { platform: 'acme', display_name: 'Acme', entity_types: [], default_mappings: {} }],
        ['Review', Review, { platform: 'acme' }],
        ['Progress', Progress, { job: { id: 'job-1', status: 'paused', platform: 'acme' } }],
    ]) {
        it(`renders ${name} inside the admin layout`, () => {
            render(page, props);
            expect(wrapper.get('[data-testid="layout"]').find('h2').exists()).toBe(true);
        });
    }
});
