import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import AiSummary from '../../src/components/AiSummary.vue';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
let fetchMock;

function answer(status, data) {
    fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: () => Promise.resolve(data) });
}

beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('AiSummary', () => {
    it('asks for nothing until the agent clicks Summarize', async () => {
        answer(200, { summary: 'Key points:\n- Charged twice' });
        const wrapper = mount(AiSummary, { props: { url: '/tickets/ESC-1/ai/summarize' } });

        expect(fetchMock).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('It is not saved.');

        await wrapper.get('[data-testid="esc-ai-summarize"]').trigger('click');
        await flush();
        await nextTick();

        expect(fetchMock).toHaveBeenCalledWith(
            '/tickets/ESC-1/ai/summarize',
            expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
        );
        expect(wrapper.get('[data-testid="esc-ai-summary-text"]').text()).toBe('Key points:\n- Charged twice');
        expect(wrapper.get('[data-testid="esc-ai-summarize"]').text()).toBe('Summarize again');
    });

    it('shows the backend message when it fails', async () => {
        answer(422, { message: 'The provider did not answer within 60 seconds.' });
        const wrapper = mount(AiSummary, { props: { url: '/s' } });

        await wrapper.get('[data-testid="esc-ai-summarize"]').trigger('click');
        await flush();
        await nextTick();

        expect(wrapper.get('[data-testid="esc-ai-summary-error"]').text()).toBe(
            'The provider did not answer within 60 seconds.',
        );
        expect(wrapper.find('[data-testid="esc-ai-summary-text"]').exists()).toBe(false);
    });

    it('falls back to a plain message when the request fails without one', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const wrapper = mount(AiSummary, { props: { url: '/s' } });

        await wrapper.get('[data-testid="esc-ai-summarize"]').trigger('click');
        await flush();
        await nextTick();

        expect(wrapper.get('[data-testid="esc-ai-summary-error"]').text()).toBe('Could not summarize this ticket.');
    });
});
