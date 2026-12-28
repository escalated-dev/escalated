import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import TwoFactor from '../../src/pages/Admin/Settings/TwoFactor.vue';

const post = vi.hoisted(() => vi.fn());

vi.mock('@inertiajs/vue3', () => ({
    usePage: () => ({ props: { escalated: { prefix: 'support' } } }),
    router: { post },
    Link: { template: '<a><slot /></a>' },
}));

let wrapper;

function render(props) {
    wrapper = mount(TwoFactor, {
        props: { enabled: true, ...props },
        global: { stubs: { EscalatedLayout: { template: '<main><slot /></main>' } } },
    });
}

const button = (text) => wrapper.findAll('button').find((entry) => entry.text() === text);

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('route', (name) => `/${name}`);
    vi.stubGlobal(
        'confirm',
        vi.fn(() => true),
    );
});

afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
});

describe('turning two-factor off', () => {
    it('keeps the plain confirmation for a backend that does not ask for a code', async () => {
        render({});
        await button('Disable 2FA').trigger('click');
        expect(confirm).toHaveBeenCalledOnce();
        expect(post.mock.lastCall.slice(0, 2)).toEqual(['/escalated.admin.two-factor.disable', {}]);
        expect(wrapper.find('form').exists()).toBe(false);
    });

    for (const disable_requires_code of [false, true]) {
        it(`shows only the enabled state when enabled (code required: ${disable_requires_code})`, async () => {
            render({ disable_requires_code });
            expect(wrapper.text()).toContain('Enabled');
            expect(wrapper.text()).not.toContain('Not Enabled');
            expect(button('Set Up Two-Factor Authentication')).toBeUndefined();
            await wrapper.setProps({ enabled: false });
            expect(wrapper.text()).toContain('Not Enabled');
            expect(button('Disable 2FA')).toBeUndefined();
        });
    }

    it('locks the form while the request is in progress', async () => {
        render({ disable_requires_code: true });
        await button('Disable 2FA').trigger('click');
        await wrapper.get('#two-factor-disable-code').setValue('123456');
        await wrapper.get('form').trigger('submit');
        const controls = wrapper.get('form').findAll('input, button');
        expect(controls).toHaveLength(4);
        controls.forEach((control) => expect(control.attributes('disabled')).toBeDefined());
    });

    it('sends the authenticator code when the backend asks for one', async () => {
        render({ disable_requires_code: true });
        await button('Disable 2FA').trigger('click');
        expect(post).not.toHaveBeenCalled();
        await wrapper.get('#two-factor-disable-code').setValue(' 123456 ');
        await wrapper.get('form').trigger('submit');
        await wrapper.get('form').trigger('submit');
        expect(post).toHaveBeenCalledOnce();
        expect(post.mock.lastCall.slice(0, 2)).toEqual(['/escalated.admin.two-factor.disable', { code: '123456' }]);
        expect(confirm).not.toHaveBeenCalled();
    });

    it('sends only the recovery code after switching to it', async () => {
        render({ disable_requires_code: true });
        await button('Disable 2FA').trigger('click');
        await wrapper.get('#two-factor-disable-code').setValue('123456');
        await button('Use a recovery code').trigger('click');
        expect(wrapper.get('#two-factor-disable-code').element.value).toBe('');
        await wrapper.get('#two-factor-disable-code').setValue('AAAA-BBBB');
        await wrapper.get('form').trigger('submit');
        expect(post.mock.lastCall[1]).toEqual({ recovery_code: 'AAAA-BBBB' });
    });

    it('shows a refused code, clears the field and allows another attempt', async () => {
        render({ disable_requires_code: true });
        await button('Disable 2FA').trigger('click');
        await wrapper.get('#two-factor-disable-code').setValue('000000');
        await wrapper.get('form').trigger('submit');
        const options = post.mock.lastCall[2];
        options.onError({ code: 'Invalid verification code.' });
        options.onFinish();
        await nextTick();
        expect(wrapper.get('[role="alert"]').text()).toBe('Invalid verification code.');
        expect(wrapper.get('#two-factor-disable-code').element.value).toBe('');
        await wrapper.get('#two-factor-disable-code').setValue('123456');
        await wrapper.get('form').trigger('submit');
        expect(post).toHaveBeenCalledTimes(2);
    });

    it('closes the form on cancel and after success', async () => {
        render({ disable_requires_code: true });
        await button('Disable 2FA').trigger('click');
        await button('Cancel').trigger('click');
        expect(wrapper.find('form').exists()).toBe(false);
        await button('Disable 2FA').trigger('click');
        await wrapper.get('#two-factor-disable-code').setValue('123456');
        await wrapper.get('form').trigger('submit');
        post.mock.lastCall[2].onSuccess();
        await nextTick();
        expect(wrapper.find('form').exists()).toBe(false);
    });
});
