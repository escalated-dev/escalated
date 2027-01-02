import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import TagSelect from '../../src/components/TagSelect.vue';

describe('TagSelect', () => {
    it('exposes the filter name and the selected state of non-submit buttons', async () => {
        const wrapper = mount(TagSelect, {
            props: {
                tags: [
                    { id: 1, name: 'Billing' },
                    { id: 2, name: 'Support' },
                ],
                modelValue: [2],
            },
        });
        expect(wrapper.get('input').attributes('aria-label')).toBe('Filter tags');
        const [first, second] = wrapper.findAll('button');
        expect(first.attributes('type')).toBe('button');
        expect(first.attributes('aria-pressed')).toBe('false');
        expect(second.attributes('aria-pressed')).toBe('true');
        await first.trigger('click');
        expect(wrapper.emitted('update:modelValue')).toEqual([[[2, 1]]]);
    });
});
