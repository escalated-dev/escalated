import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import PluginSlot from '../../src/components/PluginSlot.vue';
import { defineEscalatedPlugin } from '../../src/defineEscalatedPlugin';

const show = (component, plugins = []) =>
    mount(PluginSlot, {
        props: { slot: 'ticket.show.actions', components: [{ plugin: 'demo', component, data: { label: 'Hi' } }] },
        global: { plugins },
    });

describe('PluginSlot', () => {
    const plugin = defineEscalatedPlugin({
        name: 'demo',
        components: { DemoPanel: { props: ['label'], template: '<p class="demo">{{ label }}</p>' } },
    });

    it('shows a component the plugin registered, with its data', () => {
        expect(show('DemoPanel', [plugin]).find('.demo').text()).toBe('Hi');
    });

    it('does not take a name every object has for a registered component', () => {
        expect(() => show('constructor', [plugin])).not.toThrow();
        expect(show('constructor', [plugin]).find('.demo').exists()).toBe(false);
    });
});
