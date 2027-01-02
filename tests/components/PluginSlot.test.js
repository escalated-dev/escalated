import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import PluginSlot from '../../src/components/PluginSlot.vue';
import { defineEscalatedPlugin } from '../../src/defineEscalatedPlugin';

const plugin = (slug, name) =>
    defineEscalatedPlugin({
        slug,
        name,
        components: { Inbox: { props: ['label'], template: `<p class="inbox">${name}: {{ label }}</p>` } },
    });
const installed = [plugin('mail', 'Mail tools'), plugin('crm', 'CRM'), plugin('other-mail', 'mail')];
const show = (id, component = 'Inbox', plugins = installed) =>
    mount(PluginSlot, {
        props: { slot: 'ticket.show.actions', components: [{ plugin: id, component, data: { label: 'Hi' } }] },
        global: { plugins },
    });

describe('PluginSlot', () => {
    it('shows the component the plugin registered, by slug or name, with its data', () => {
        expect(show('mail').find('.inbox').text()).toBe('Mail tools: Hi');
        expect(show('Mail tools').find('.inbox').text()).toBe('Mail tools: Hi');
        expect(show('crm').find('.inbox').text()).toBe('CRM: Hi');
    });

    it('takes a slug before another plugin with that name, in any order', () => {
        for (const plugins of [installed, [...installed].reverse()]) {
            expect(show('mail', 'Inbox', plugins).find('.inbox').text()).toBe('Mail tools: Hi');
        }
    });

    it('does not show the component of another plugin', () => {
        const empty = defineEscalatedPlugin({ slug: 'mail', name: 'Mail tools' });
        expect(
            show('mail', 'Inbox', [plugin('other-mail', 'mail'), empty])
                .find('.inbox')
                .exists(),
        ).toBe(false);
        expect(show('other').find('.inbox').exists()).toBe(false);
        expect(show('mail', 'constructor').find('.inbox').exists()).toBe(false);
    });
});
