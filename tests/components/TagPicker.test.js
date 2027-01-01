import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import TagPicker from '../../src/components/TagPicker.vue';

const tags = [
    { id: 1, name: 'Billing' },
    { id: 2, name: 'Returns' },
    { id: 3, name: 'Support' },
];
let wrapper;
function picker(modelValue = []) {
    wrapper = mount(TagPicker, { props: { open: true, tags, modelValue }, attachTo: document.body });
    return wrapper.get('input');
}
afterEach(() => wrapper?.unmount());

describe('TagPicker', () => {
    it('can jump to either edge of the menu without stealing text editing keys', async () => {
        const input = picker();
        input.element.focus();
        await input.trigger('keydown', { key: 'End' });
        expect(document.activeElement).toBe(input.element);
        await input.trigger('keydown', { key: 'ArrowUp' });
        const rows = wrapper.findAll('button');
        expect(document.activeElement).toBe(rows[2].element);
        await rows[2].trigger('keydown', { key: 'Home' });
        expect(document.activeElement).toBe(rows[0].element);
        await rows[0].trigger('keydown', { key: 'End' });
        expect(document.activeElement).toBe(rows[2].element);
    });
    it('toggles the first match with Enter without closing the picker', async () => {
        const input = picker([1]);
        await input.setValue('ret');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('update:modelValue')).toEqual([[[1, 2]]]);
        expect(wrapper.emitted('update:open')).toBeUndefined();
    });
    it('changes no tag when Enter is pressed before anything is typed', async () => {
        const input = picker([1]);
        await input.trigger('keydown', { key: 'Enter' });
        await input.setValue('   ');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });
    it('changes a tag once while Enter is held down', async () => {
        const input = picker();
        await input.setValue('ret');
        await input.trigger('keydown', { key: 'Enter' });
        await wrapper.setProps({ modelValue: [2] });
        await input.trigger('keydown', { key: 'Enter', repeat: true });
        expect(wrapper.emitted('update:modelValue')).toEqual([[[2]]]);
    });
    it('ignores Enter during composition or when nothing matches', async () => {
        const input = picker();
        await input.setValue('ret');
        await input.trigger('keydown', { key: 'Enter', isComposing: true });
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
        await input.setValue('missing');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });
});
