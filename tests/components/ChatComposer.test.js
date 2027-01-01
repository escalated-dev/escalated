import { describe, it, expect, vi, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { computed } from 'vue';
import ChatComposer from '../../src/components/ChatComposer.vue';

function mountComposer(props = {}, dark = false) {
    return mount(ChatComposer, {
        props: {
            ...props,
        },
        global: {
            provide: {
                'esc-dark': computed(() => dark),
            },
        },
    });
}

describe('ChatComposer', () => {
    describe('send on enter', () => {
        it('emits send event on Enter key', async () => {
            const wrapper = mountComposer();
            const textarea = wrapper.find('textarea');

            await textarea.setValue('Hello world');
            await textarea.trigger('keydown', { key: 'Enter', shiftKey: false });

            expect(wrapper.emitted('send')).toBeTruthy();
            expect(wrapper.emitted('send')[0][0].body).toBe('Hello world');
        });

        it('does not send on Shift+Enter', async () => {
            const wrapper = mountComposer();
            const textarea = wrapper.find('textarea');

            await textarea.setValue('Hello');
            await textarea.trigger('keydown', { key: 'Enter', shiftKey: true });

            expect(wrapper.emitted('send')).toBeFalsy();
        });

        it('does not send when input is empty', async () => {
            const wrapper = mountComposer();
            const textarea = wrapper.find('textarea');

            await textarea.setValue('');
            await textarea.trigger('keydown', { key: 'Enter', shiftKey: false });

            expect(wrapper.emitted('send')).toBeFalsy();
        });
    });

    describe('mentions', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
            vi.useRealTimers();
        });

        async function typeInto(textarea, value) {
            textarea.element.value = value;
            textarea.element.setSelectionRange(value.length, value.length);
            await textarea.trigger('input');
        }

        it.each(['ArrowUp', 'ArrowDown'])(
            'drops a mention that found nobody yet when %s moves the caret',
            async (key) => {
                vi.useFakeTimers();
                let answer;
                vi.stubGlobal(
                    'fetch',
                    vi.fn(() => new Promise((resolve) => (answer = resolve))),
                );
                const wrapper = mountComposer();
                const textarea = wrapper.find('textarea');
                await typeInto(textarea, 'First line\n@');
                const event = new window.KeyboardEvent('keydown', { key, cancelable: true });
                textarea.element.dispatchEvent(event);
                expect(event.defaultPrevented).toBe(false);
                answer({ ok: true, json: async () => [{ id: 1, name: 'Aaron' }] });
                await vi.runAllTimersAsync();
                expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
                await textarea.trigger('keydown', { key: 'Tab' });
                expect(textarea.element.value).toBe('First line\n@');
                wrapper.unmount();
            },
        );

        it('neither sends nor picks a stale agent on Enter while a newer search is pending', async () => {
            vi.useFakeTimers();
            vi.stubGlobal(
                'fetch',
                vi.fn(async (url) => ({
                    ok: true,
                    json: async () => (url.endsWith('q=') ? [{ id: 1, name: 'Aaron' }] : [{ id: 2, name: 'Alice' }]),
                })),
            );
            const wrapper = mountComposer();
            const textarea = wrapper.find('textarea');

            await typeInto(textarea, '@');
            await vi.runAllTimersAsync();
            await typeInto(textarea, '@alice please look');
            await textarea.trigger('keydown', { key: 'Enter', shiftKey: false });

            expect(wrapper.emitted('send')).toBeFalsy();
            expect(textarea.element.value).toBe('@alice please look');
            // The dropdown stays up with the previous list while searching.
            expect(wrapper.find('[role="listbox"]').exists()).toBe(true);
            expect(wrapper.text()).toContain('Aaron');

            await vi.runAllTimersAsync();
            await textarea.trigger('keydown', { key: 'Enter', shiftKey: false });

            expect(wrapper.emitted('send')).toBeFalsy();
            expect(textarea.element.value).toBe('@{Alice} ');
        });
    });

    describe('disabled state', () => {
        it('disables textarea when disabled prop is true', () => {
            const wrapper = mountComposer({ disabled: true });
            const textarea = wrapper.find('textarea');
            expect(textarea.attributes('disabled')).toBeDefined();
        });

        it('disables send button when disabled', () => {
            const wrapper = mountComposer({ disabled: true });
            const sendBtn = wrapper.find('button[aria-label="Send message"]');
            expect(sendBtn.attributes('disabled')).toBeDefined();
        });
    });

    describe('internal note toggle', () => {
        it('shows note toggle when allowNotes is true', () => {
            const wrapper = mountComposer({ allowNotes: true });
            expect(wrapper.text()).toContain('Note');
        });

        it('hides note toggle when allowNotes is false', () => {
            const wrapper = mountComposer({ allowNotes: false });
            // Should not show the internal note toggle button
            const noteBtn = wrapper.find('button[aria-label="Internal note"]');
            expect(noteBtn.exists()).toBe(false);
        });

        it('toggles note mode on click', async () => {
            const wrapper = mountComposer({ allowNotes: true });
            const noteBtn = wrapper.find('button[aria-label="Internal note"]');
            await noteBtn.trigger('click');

            // Should change styling to note mode (yellow in light mode)
            expect(noteBtn.classes().join(' ')).toContain('yellow');
        });
    });

    describe('typing indicator', () => {
        it('emits typing event on input', async () => {
            const wrapper = mountComposer();
            const textarea = wrapper.find('textarea');

            await textarea.setValue('t');
            await textarea.trigger('input');

            expect(wrapper.emitted('typing')).toBeTruthy();
        });
    });

    describe('attachment button', () => {
        it('shows attachment button by default', () => {
            const wrapper = mountComposer();
            const attachBtn = wrapper.find('button[aria-label="Attach file"]');
            expect(attachBtn.exists()).toBe(true);
        });

        it('hides attachment button when allowAttachments is false', () => {
            const wrapper = mountComposer({ allowAttachments: false });
            const attachBtn = wrapper.find('button[aria-label="Attach file"]');
            expect(attachBtn.exists()).toBe(false);
        });
    });

    describe('clears input after send', () => {
        it('clears textarea after sending', async () => {
            const wrapper = mountComposer();
            const textarea = wrapper.find('textarea');

            await textarea.setValue('Test message');
            await textarea.trigger('keydown', { key: 'Enter', shiftKey: false });

            expect(textarea.element.value).toBe('');
        });
    });
});
