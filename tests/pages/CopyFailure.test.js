import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ApiTokens from '../../src/pages/Admin/ApiTokens/Index.vue';
import GuestShow from '../../src/pages/Guest/Show.vue';

const form = vi.hoisted(() => ({}));
vi.mock('@inertiajs/vue3', () => ({
    usePage: () => ({ props: { escalated: { prefix: 'support' } } }),
    useForm: (data) => Object.assign(form, { ...data, errors: {}, reset: vi.fn() }),
    router: { post: vi.fn(), on: () => () => {} },
    Link: { template: '<a><slot /></a>' },
}));

let wrapper;
function render(page, props) {
    vi.stubGlobal('route', (name) => `/${name}`);
    wrapper = mount(page, {
        props,
        global: {
            mocks: { route: globalThis.route },
            stubs: { EscalatedLayout: { template: '<main><slot /></main>' } },
        },
    });
}
const button = (text) => wrapper.findAll('button').find((el) => el.text() === text);

afterEach(() => {
    wrapper.unmount();
    vi.unstubAllGlobals();
});

// Browsers offer the clipboard on secure pages only, and may refuse it there.
describe.each([
    ['is missing', undefined],
    ['refuses', { writeText: () => Promise.reject(new Error('denied')) }],
])('when the clipboard %s', (_, clipboard) => {
    it('says that the ticket link was not copied', async () => {
        render(GuestShow, {
            ticket: { status: 'open', reference: 'ESC-1', subject: 'Hello', replies: [] },
            token: 't',
        });
        vi.stubGlobal('navigator', { clipboard });
        await button('Copy Link').trigger('click');
        await flushPromises();
        expect(button('Copied!')).toBeUndefined();
        expect(wrapper.get('[role="alert"]').text()).toContain('Could not copy');
    });

    it('says that the API token was not copied', async () => {
        render(ApiTokens, { tokens: [], users: [], api_enabled: true });
        form.post = (url, options) => options.onSuccess({ props: { flash: { plain_text_token: 'secret-token' } } });
        wrapper.vm.createToken();
        await flushPromises();
        vi.stubGlobal('navigator', { clipboard });
        await button('Copy').trigger('click');
        await flushPromises();
        expect(wrapper.get('[role="alert"]').text()).toContain('Could not copy');

        wrapper.vm.createToken();
        await flushPromises();
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });
});

it('takes back "Copied!" when the next copy fails', async () => {
    render(GuestShow, {
        ticket: { status: 'open', reference: 'ESC-1', subject: 'Hello', replies: [] },
        token: 't',
    });
    const writeText = vi.fn().mockResolvedValueOnce().mockRejectedValueOnce(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await button('Copy Link').trigger('click');
    await flushPromises();
    await button('Copied!').trigger('click');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('Could not copy');
    expect(button('Copied!')).toBeUndefined();
});

describe('a second click while the first copy is pending', () => {
    const pending = () => {
        const answers = [];
        const writeText = vi.fn(() => new Promise((resolve, reject) => answers.push({ resolve, reject })));
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        return { answers, writeText };
    };

    it('is ignored for the ticket link', async () => {
        render(GuestShow, {
            ticket: { status: 'open', reference: 'ESC-1', subject: 'Hello', replies: [] },
            token: 't',
        });
        const { answers, writeText } = pending();
        await button('Copy Link').trigger('click');
        await button('Copy Link').trigger('click');
        expect(writeText).toHaveBeenCalledTimes(1);

        answers[0].resolve();
        await flushPromises();
        await button('Copied!').trigger('click');
        expect(writeText).toHaveBeenCalledTimes(2);
    });

    it('is ignored for the API token', async () => {
        render(ApiTokens, { tokens: [], users: [], api_enabled: true });
        form.post = (url, options) => options.onSuccess({ props: { flash: { plain_text_token: 'secret-token' } } });
        wrapper.vm.createToken();
        await flushPromises();
        const { answers, writeText } = pending();
        await button('Copy').trigger('click');
        await button('Copy').trigger('click');
        expect(writeText).toHaveBeenCalledTimes(1);

        answers[0].reject(new Error('denied'));
        await flushPromises();
        await button('Copy').trigger('click');
        expect(writeText).toHaveBeenCalledTimes(2);
    });
});
