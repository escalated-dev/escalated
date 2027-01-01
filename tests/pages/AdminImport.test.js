import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { router } from '@inertiajs/vue3';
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

    it('follows an import that was resumed before its worker started', async () => {
        vi.useFakeTimers();
        const visit = vi.spyOn(router, 'post').mockImplementation(() => {});
        render(Progress, { job: { id: 'job-1', status: 'paused', platform: 'acme' } });
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ status: 'importing' }) }));

        await wrapper
            .findAll('button')
            .find((button) => button.text() === 'Resume')
            .trigger('click');
        await wrapper.setProps({ job: { id: 'job-1', status: 'paused', platform: 'acme' } });
        visit.mock.calls[0][2].onSuccess();
        expect(wrapper.get('h2').text()).toContain('paused');

        await vi.advanceTimersByTimeAsync(3000);
        await flushPromises();
        expect(wrapper.get('h2').text()).toContain('importing');
    });

    it('does not poll when resuming leads to another page', async () => {
        vi.useFakeTimers();
        const visit = vi.spyOn(router, 'post').mockImplementation(() => {});
        render(Progress, { job: { id: 'job-1', status: 'paused', platform: 'acme' } });
        const fetch = vi.fn().mockResolvedValue({ json: async () => ({ status: 'paused' }) });
        vi.stubGlobal('fetch', fetch);

        await wrapper
            .findAll('button')
            .find((button) => button.text() === 'Resume')
            .trigger('click');
        wrapper.unmount();
        visit.mock.calls[0][2].onSuccess();

        await vi.advanceTimersByTimeAsync(9000);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('stops following an import that was paused, whatever a slow answer says', async () => {
        vi.useFakeTimers();
        const visit = vi.spyOn(router, 'post').mockImplementation(() => {});
        // Inertia hands over the same object again when the job looks as it did before.
        const paused = { id: 'job-1', status: 'paused', platform: 'acme' };
        render(Progress, { job: paused });
        let answer;
        const fetch = vi.fn(() => new Promise((resolve) => (answer = resolve)));
        vi.stubGlobal('fetch', fetch);
        const reply = (status) => answer({ json: async () => ({ status }) });
        const press = (label) =>
            wrapper
                .findAll('button')
                .find((button) => button.text() === label)
                .trigger('click');

        await press('Resume');
        visit.mock.calls[0][2].onSuccess();
        await vi.advanceTimersByTimeAsync(3000);
        reply('importing');
        await flushPromises();
        await vi.advanceTimersByTimeAsync(3000);
        expect(fetch).toHaveBeenCalledTimes(2);

        await press('Pause');
        visit.mock.calls[1][2].onSuccess();
        reply('importing');
        await flushPromises();
        expect(wrapper.get('h2').text()).toContain('paused');
        await vi.advanceTimersByTimeAsync(9000);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('stops following an import whose new props say it was paused', async () => {
        vi.useFakeTimers();
        render(Progress, { job: { id: 'job-1', status: 'importing', platform: 'acme' } });
        const fetch = vi.fn().mockResolvedValue({ json: async () => ({ status: 'importing' }) });
        vi.stubGlobal('fetch', fetch);
        await wrapper.setProps({ job: { id: 'job-1', status: 'paused', platform: 'acme' } });
        await vi.advanceTimersByTimeAsync(9000);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('lets a start that failed be tried again', async () => {
        const visit = vi.spyOn(router, 'post').mockImplementation(() => {});
        render(Review, { platform: 'acme' });
        const start = wrapper.findAll('button').at(-1);
        await start.trigger('click');
        const [, , options] = visit.mock.calls[0];
        options.onStart({});
        await flushPromises();
        expect(start.attributes('disabled')).toBeDefined();

        await options.onError({ field_mappings: 'The field mappings are invalid.' });
        await options.onFinish({});
        await flushPromises();
        expect(start.attributes('disabled')).toBeUndefined();
        expect(wrapper.get('[role="alert"]').text()).toContain('The field mappings are invalid.');
    });

    it('names the credential boxes and announces a refused connection', async () => {
        const field = { name: 'api_key', label: 'API key', type: 'password', help: 'From your account page' };
        render(Connect, { platform: 'acme', display_name: 'Acme', credential_fields: [field] });
        const input = wrapper.get('input');
        expect(wrapper.get(`label[for="${input.attributes('id')}"]`).text()).toBe('API key');
        expect(wrapper.get(`#${input.attributes('aria-describedby')}`).text()).toBe('From your account page');

        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({ json: async () => ({ success: false, error: 'Wrong key.' }) }),
        );
        await wrapper.findAll('button')[0].trigger('click');
        await flushPromises();
        expect(wrapper.get('[role="alert"]').text()).toBe('Wrong key.');
    });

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
