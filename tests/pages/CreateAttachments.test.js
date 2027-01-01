import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import { router } from '@inertiajs/core';
import CustomerCreate from '../../src/pages/Customer/Create.vue';
import GuestCreate from '../../src/pages/Guest/Create.vue';

const state = vi.hoisted(() => ({ page: null }));
vi.mock('@inertiajs/vue3', async (original) => ({ ...(await original()), usePage: () => state.page }));

let wrapper;
beforeEach(() => {
    state.page = reactive({ props: { escalated: {} } });
    vi.stubGlobal('route', (name) => `/${name}`);
});
afterEach(() => {
    wrapper?.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const png = new window.File(['a'], 'screen.png', { type: 'image/png' });
const log = new window.File(['b'], 'error.log', { type: 'text/plain' });

async function choose(...files) {
    const input = wrapper.get('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: files, configurable: true });
    await input.trigger('change');
}

for (const [name, page] of [
    ['customer', CustomerCreate],
    ['guest', GuestCreate],
]) {
    describe(`files on the ${name} ticket form`, () => {
        beforeEach(() => {
            wrapper = mount(page, {
                props: { departments: [], priorities: ['medium'] },
                global: {
                    stubs: { EscalatedLayout: { template: '<main><slot /></main>' }, PluginSlot: true },
                    mocks: { route: globalThis.route },
                },
            });
        });

        it('lists the chosen files and sends them', async () => {
            const post = vi.spyOn(router, 'post').mockImplementation(() => {});
            await choose(png);
            await choose(log);
            expect(wrapper.findAll('li').map((item) => item.get('span').text())).toEqual(['screen.png', 'error.log']);

            await wrapper.get('button[aria-label="Remove screen.png"]').trigger('click');
            await wrapper.get('form').trigger('submit');
            await flushPromises();
            expect(post.mock.calls[0][1].attachments.map((file) => file.name)).toEqual(['error.log']);
        });

        it('names every field and opens the file picker from the keyboard', async () => {
            for (const control of wrapper.get('form').findAll('input:not([type="file"]), textarea, select')) {
                expect(wrapper.find(`label[for="${control.attributes('id')}"]`).exists()).toBe(true);
            }
            const click = vi.spyOn(wrapper.get('input[type="file"]').element, 'click').mockImplementation(() => {});
            const zone = wrapper.get('[role="button"]');
            expect(zone.attributes('tabindex')).toBe('0');
            await zone.trigger('keydown', { key: 'Enter' });
            await zone.trigger('keydown', { key: ' ' });
            expect(click).toHaveBeenCalledTimes(2);
        });

        it('shows why a file was refused', async () => {
            vi.spyOn(router, 'post').mockImplementation((url, data, options) => {
                options.onError({ 'attachments.0': 'The file is too large.', subject: 'Too long.' });
            });
            await choose(png);
            await wrapper.get('form').trigger('submit');
            await flushPromises();
            await nextTick();
            const alerts = () => wrapper.findAll('[role="alert"]').map((alert) => alert.text());
            expect(alerts()).toEqual(['Too long.', 'The file is too large.']);

            await wrapper.get('button[aria-label="Remove screen.png"]').trigger('click');
            await nextTick();
            expect(alerts()).toEqual(['Too long.']);
        });
    });
}
