import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import Index from '../../src/pages/Admin/Import/Index.vue';
import Connect from '../../src/pages/Admin/Import/Connect.vue';
import Mapping from '../../src/pages/Admin/Import/Mapping.vue';
import Review from '../../src/pages/Admin/Import/Review.vue';
import Progress from '../../src/pages/Admin/Import/Progress.vue';

vi.mock('../../src/components/EscalatedLayout.vue', () => ({
    default: { props: ['title'], template: '<main data-testid="layout"><slot /></main>' },
}));

let wrapper;
afterEach(() => {
    wrapper?.unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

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

    it('follows a paused import again once it is resumed', async () => {
        vi.useFakeTimers();
        const fetch = vi.fn().mockResolvedValue({ json: async () => ({ status: 'completed' }) });
        render(Progress, { job: { id: 'job-1', status: 'paused', platform: 'acme' } });
        vi.stubGlobal('fetch', fetch);

        // Inertia keeps the page and hands it the job as it is after the visit.
        await wrapper.setProps({ job: { id: 'job-1', status: 'importing', platform: 'acme' } });
        expect(wrapper.get('h2').text()).toContain('importing');

        await vi.advanceTimersByTimeAsync(3000);
        await flushPromises();
        expect(wrapper.get('h2').text()).toContain('completed');

        await vi.advanceTimersByTimeAsync(9000);
        expect(fetch).toHaveBeenCalledTimes(1);
    });
});
