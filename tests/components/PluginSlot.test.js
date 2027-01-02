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
const show = (id, component = 'Inbox') =>
    mount(PluginSlot, {
        props: { slot: 'ticket.show.actions', components: [{ plugin: id, component, data: { label: 'Hi' } }] },
        global: { plugins: [plugin('mail', 'Mail tools'), plugin('crm', 'CRM')] },
    });

describe('PluginSlot', () => {
    it('shows the component the plugin registered, by slug or name, with its data', () => {
        expect(show('mail').find('.inbox').text()).toBe('Mail tools: Hi');
        expect(show('Mail tools').find('.inbox').text()).toBe('Mail tools: Hi');
        expect(show('crm').find('.inbox').text()).toBe('CRM: Hi');
    });

    it('does not show the component of another plugin', () => {
        expect(show('other').find('.inbox').exists()).toBe(false);
        expect(show('mail', 'constructor').find('.inbox').exists()).toBe(false);
    });
});
