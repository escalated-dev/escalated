import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import { router } from '@inertiajs/core';
import CustomerCreate from '../../src/pages/Customer/Create.vue';
import CustomerShow from '../../src/pages/Customer/Show.vue';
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
        const render = (props) => {
            wrapper = mount(page, {
                props: { departments: [], priorities: ['medium'], ...props },
                global: {
                    stubs: { EscalatedLayout: { template: '<main><slot /></main>' }, PluginSlot: true },
                    mocks: { route: globalThis.route },
                },
            });
        };
        beforeEach(() => render());

        it('asks for no files and sends none when the backend takes none', async () => {
            wrapper.unmount();
            render({ attachmentsEnabled: false });
            const post = vi.spyOn(router, 'post').mockImplementation(() => {});
            expect(wrapper.find('input[type="file"]').exists()).toBe(false);
            expect(wrapper.text()).not.toContain('Attachments');

            await wrapper.get('form').trigger('submit');
            await flushPromises();
            expect(post.mock.calls[0][1]).toHaveProperty('subject');
            expect(post.mock.calls[0][1]).not.toHaveProperty('attachments');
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
                options.onError({
                    'attachments.0': 'The file is too large.',
                    'attachments.1': 'This type is not allowed.',
                    subject: 'Too long.',
                });
            });
            await choose(png);
            await choose(log);
            await wrapper.get('form').trigger('submit');
            await flushPromises();
            await nextTick();
            const alerts = () => wrapper.findAll('[role="alert"]').map((alert) => alert.text());
            expect(alerts()).toEqual(['Too long.', 'The file is too large.', 'This type is not allowed.']);

            await wrapper.get('button[aria-label="Remove screen.png"]').trigger('click');
            await nextTick();
            expect(alerts()).toEqual(['Too long.']);
        });
    });
}

describe('files on a customer reply', () => {
    it.each([
        ['offers them by default', {}, true],
        ['leaves them out when the backend takes none', { attachmentsEnabled: false }, false],
    ])('%s', async (_, props, offered) => {
        wrapper = mount(CustomerShow, {
            props: { ticket: { reference: 'ESC-1', subject: 'Hello', status: 'open', replies: [] }, ...props },
            global: {
                stubs: { EscalatedLayout: { template: '<main><slot /></main>' }, PluginSlot: true },
                mocks: { route: globalThis.route },
            },
        });
        const post = vi.spyOn(router, 'post').mockImplementation(() => {});
        expect(wrapper.find('input[type="file"]').exists()).toBe(offered);

        await wrapper.get('textarea').setValue('Any news?');
        await wrapper
            .findAll('button')
            .find((button) => button.text() === 'Send Reply')
            .trigger('click');
        expect(post.mock.calls[0][1].body).toBe('Any news?');
        expect('attachments' in post.mock.calls[0][1]).toBe(offered);
    });
});
