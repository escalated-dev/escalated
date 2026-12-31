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
    it('toggles the first match with Enter without closing the picker', async () => {
        const input = picker([1]);
        await input.setValue('ret');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('update:modelValue')).toEqual([[[1, 2]]]);
        expect(wrapper.emitted('update:open')).toBeUndefined();
    });
    it('ignores Enter during composition or when nothing matches', async () => {
        const input = picker();
        await input.trigger('keydown', { key: 'Enter', isComposing: true });
        await input.setValue('missing');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });
});
