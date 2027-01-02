import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import ReplyComposer from '../../src/components/ReplyComposer.vue';
import SatisfactionRating from '../../src/components/SatisfactionRating.vue';

const post = vi.hoisted(() => vi.fn());
vi.mock('@inertiajs/vue3', () => ({ router: { post } }));

let wrapper;
afterEach(() => {
    wrapper.unmount();
    post.mockReset();
});

const refuse = (errors) => {
    post.mockImplementationOnce((url, data, options) => {
        options.onError(errors);
        options.onFinish();
    });
};

describe('what a refused request shows', () => {
    it('keeps the reply and says why it was refused', async () => {
        wrapper = mount(ReplyComposer, { props: { action: '/reply' } });
        await wrapper.get('textarea').setValue('Any news?');
        refuse({ 'attachments.0': 'The file is too large.' });
        const send = wrapper.findAll('button').at(-1);
        await send.trigger('click');
        expect(wrapper.get('[role="alert"]').text()).toBe('The file is too large.');
        expect(wrapper.get('textarea').element.value).toBe('Any news?');
        expect(send.element.disabled).toBe(false);

        await send.trigger('click');
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });

    it('says why a rating was refused', async () => {
        wrapper = mount(SatisfactionRating, { props: { action: '/rate' } });
        await wrapper.get('button[aria-label="Rate 4 stars"]').trigger('click');
        expect(wrapper.get('button[aria-label="Rate 4 stars"]').attributes('aria-pressed')).toBe('true');
        refuse({ rating: 'This ticket has already been rated.' });
        await wrapper.findAll('button').at(-1).trigger('click');
        expect(wrapper.get('[role="alert"]').text()).toBe('This ticket has already been rated.');
    });
});
