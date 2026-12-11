import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { useForm } from '@inertiajs/vue3';
import { setLocale } from '../../src/composables/useI18n';
import EmailSettings from '../../src/pages/Admin/Settings/EmailSettings.vue';

/**
 * The ticket email switches on the email settings page.
 *
 * Some backends send ticket notification email behind two admin switches and
 * pass `notifyAgentsByEmail` / `notifyRequestersByEmail`; the rest pass
 * neither. A backend that does not pass them must see exactly the page it saw
 * before: no Notifications section, and no new fields in what is posted.
 */
const forms = vi.hoisted(() => []);

vi.mock('@inertiajs/vue3', async () => {
    const { reactive } = await import('vue');

    return {
        useForm: vi.fn((data) => {
            const form = reactive({ ...data, errors: {}, processing: false, recentlySuccessful: false, post: vi.fn() });
            forms.push(form);
            return form;
        }),
        usePage: vi.fn(() => ({ props: { escalated: { prefix: 'support', is_admin: true } } })),
        router: { post: vi.fn() },
        Link: { template: '<a><slot /></a>' },
    };
});

vi.stubGlobal(
    'route',
    vi.fn((name) => `/${name}`),
);

const mountOptions = {
    global: {
        stubs: { EscalatedLayout: { template: '<div><slot /></div>' } },
        mocks: { route: (name) => `/${name}` },
    },
};

const baseProps = { addresses: [], defaultReplyAddress: '' };

function mountPage(props = {}) {
    return mount(EmailSettings, { props: { ...baseProps, ...props }, ...mountOptions });
}

const postedFields = () => Object.keys(useForm.mock.calls.at(-1)[0]);
const lastForm = () => forms.at(-1);
const toggle = (wrapper, field) => wrapper.find(`button[role="switch"][data-field="${field}"]`);

beforeEach(() => {
    vi.clearAllMocks();
    forms.length = 0;
});

afterEach(() => setLocale('en'));

describe('Admin/Settings/EmailSettings ticket email switches', () => {
    it('shows no Notifications section and posts no switch when the backend passes neither prop', async () => {
        const wrapper = mountPage();

        expect(wrapper.text()).not.toContain('Notifications');
        expect(wrapper.find('button[role="switch"]').exists()).toBe(false);
        expect(postedFields()).toEqual(['addresses', 'default_reply_address']);

        await wrapper.find('form').trigger('submit');
        expect(lastForm().post).toHaveBeenCalledWith('/escalated.admin.settings.email.update');
        expect(lastForm()).not.toHaveProperty('notify_agents_by_email');
        expect(lastForm()).not.toHaveProperty('notify_requesters_by_email');
    });

    it('shows both switches with their saved values when the backend passes both props', () => {
        const wrapper = mountPage({ notifyAgentsByEmail: true, notifyRequestersByEmail: false });

        expect(wrapper.text()).toContain('Notifications');
        expect(wrapper.text()).toContain('Email agents about ticket activity');
        expect(wrapper.text()).toContain('Email requesters about ticket activity');
        expect(toggle(wrapper, 'notify_agents_by_email').attributes('aria-checked')).toBe('true');
        expect(toggle(wrapper, 'notify_requesters_by_email').attributes('aria-checked')).toBe('false');
        expect(postedFields()).toEqual([
            'addresses',
            'default_reply_address',
            'notify_agents_by_email',
            'notify_requesters_by_email',
        ]);
        expect(lastForm().notify_agents_by_email).toBe(true);
        expect(lastForm().notify_requesters_by_email).toBe(false);
    });

    it('treats two props that are both false as present', () => {
        const wrapper = mountPage({ notifyAgentsByEmail: false, notifyRequestersByEmail: false });

        expect(wrapper.findAll('button[role="switch"]')).toHaveLength(2);
        expect(lastForm().notify_agents_by_email).toBe(false);
        expect(lastForm().notify_requesters_by_email).toBe(false);
    });

    it('says in each help line that the switch is off by default and notes are never emailed', () => {
        const wrapper = mountPage({ notifyAgentsByEmail: false, notifyRequestersByEmail: false });

        for (const field of ['notify_agents_by_email', 'notify_requesters_by_email']) {
            const help = wrapper.find(`#${field}-help`);
            expect(help.text()).toContain('Off by default.');
            expect(help.text()).toContain('Internal notes are never emailed.');
            expect(toggle(wrapper, field).attributes('aria-describedby')).toBe(`${field}-help`);
            expect(toggle(wrapper, field).attributes('aria-labelledby')).toBe(`${field}-label`);
        }
    });

    it('flips the form value when a switch is clicked and posts it', async () => {
        const wrapper = mountPage({ notifyAgentsByEmail: false, notifyRequestersByEmail: true });

        await toggle(wrapper, 'notify_agents_by_email').trigger('click');
        await toggle(wrapper, 'notify_requesters_by_email').trigger('click');

        expect(lastForm().notify_agents_by_email).toBe(true);
        expect(lastForm().notify_requesters_by_email).toBe(false);
        expect(toggle(wrapper, 'notify_agents_by_email').attributes('aria-checked')).toBe('true');
        expect(toggle(wrapper, 'notify_requesters_by_email').attributes('aria-checked')).toBe('false');

        await wrapper.find('form').trigger('submit');
        expect(lastForm().post).toHaveBeenCalledTimes(1);
    });

    it('shows and posts only the switch the backend passes', () => {
        const wrapper = mountPage({ notifyAgentsByEmail: true });

        expect(toggle(wrapper, 'notify_agents_by_email').exists()).toBe(true);
        expect(toggle(wrapper, 'notify_requesters_by_email').exists()).toBe(false);
        expect(postedFields()).toEqual(['addresses', 'default_reply_address', 'notify_agents_by_email']);
    });

    it('shows a validation error the backend returns for a switch', async () => {
        const wrapper = mountPage({ notifyAgentsByEmail: false, notifyRequestersByEmail: false });

        lastForm().errors = { notify_agents_by_email: 'The notify agents by email field must be true or false.' };
        await wrapper.vm.$nextTick();

        expect(wrapper.text()).toContain('The notify agents by email field must be true or false.');
    });

    it('falls back to English in a locale without the strings', () => {
        setLocale('de');
        const wrapper = mountPage({ notifyAgentsByEmail: false, notifyRequestersByEmail: false });

        expect(wrapper.text()).not.toContain('admin.settings.notify_agents_by_email');
        expect(wrapper.find('#notify_agents_by_email-label').text()).not.toBe('');
    });
});
