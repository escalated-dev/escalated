import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { computed, reactive } from 'vue';
import ChatComposer from '../../src/components/ChatComposer.vue';
import { keptDrafts } from '../../src/components/ChatComposerBox.vue';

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
    beforeEach(() => keptDrafts.clear());

    it('keeps text when Enter confirms an IME candidate', async () => {
        const wrapper = mountComposer();
        await wrapper.get('textarea').setValue('こんにちは');
        await wrapper.get('textarea').trigger('keydown', { key: 'Enter', isComposing: true });
        expect(wrapper.emitted('send')).toBeUndefined();
        expect(wrapper.get('textarea').element.value).toBe('こんにちは');
    });

    it('does not broadcast internal note activity to the chat', async () => {
        vi.stubGlobal('fetch', vi.fn());
        const wrapper = mountComposer({ allowNotes: true, typingEndpoint: '/typing' });
        try {
            await wrapper.get('button[aria-label="Internal note"]').trigger('click');
            await wrapper.get('textarea').setValue('Internal');
            expect(wrapper.emitted('typing')).toBeUndefined();
            expect(fetch).not.toHaveBeenCalled();
        } finally {
            wrapper.unmount();
            vi.unstubAllGlobals();
        }
    });

    it.each(['network', 'http'])('preserves the message for retry after a %s failure', async (kind) => {
        const request = vi.fn();
        if (kind === 'network') request.mockRejectedValueOnce(new Error('offline'));
        else request.mockResolvedValueOnce({ ok: false, status: 422 });
        request.mockResolvedValueOnce({ ok: true });
        vi.stubGlobal('fetch', request);
        const wrapper = mountComposer({ sendEndpoint: '/messages' });
        try {
            const input = wrapper.get('textarea');
            await input.setValue('Please keep this');
            await input.trigger('keydown', { key: 'Enter' });
            await flushPromises();
            expect(input.element.value).toBe('Please keep this');
            expect(wrapper.get('[role="alert"]').text()).toContain('Message not sent');
            await input.trigger('keydown', { key: 'Enter' });
            await flushPromises();
            expect(input.element.value).toBe('');
            expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        } finally {
            wrapper.unmount();
            vi.unstubAllGlobals();
        }
    });

    it.each(['endpoint', 'host'])('sends each line once when the agent keeps typing (%s)', async (kind) => {
        const finish = [];
        const wait = () => new Promise((resolve) => finish.push(resolve));
        vi.stubGlobal('fetch', vi.fn(wait));
        const sent = [];
        const wrapper = mountComposer({
            sendEndpoint: kind === 'endpoint' ? '/messages' : '',
            onSend: (payload, waitUntil) => {
                sent.push(payload.body);
                waitUntil?.(wait());
            },
        });
        try {
            const input = wrapper.get('textarea');
            await input.setValue('Hello');
            await input.trigger('keydown', { key: 'Enter' });
            expect(input.element.value).toBe('');
            await input.setValue(input.element.value + 'Next');
            finish[0]({ ok: true });
            await flushPromises();
            expect(input.element.value).toBe('Next');
            await input.trigger('keydown', { key: 'Enter' });
            expect(sent).toEqual(['Hello', 'Next']);
        } finally {
            wrapper.unmount();
            vi.unstubAllGlobals();
        }
    });

    it('does not hold back the next line while the host is still sending the first', async () => {
        const wrapper = mountComposer({ onSend: (_, waitUntil) => waitUntil(new Promise(() => {})) });
        const input = wrapper.get('textarea');
        for (const line of ['One', 'Two']) {
            await input.setValue(line);
            await input.trigger('keydown', { key: 'Enter' });
        }
        expect(wrapper.emitted('send').map(([payload]) => payload.body)).toEqual(['One', 'Two']);
        wrapper.unmount();
    });

    it('shows a refused line beside newer text, then puts it back once the box is free', async () => {
        const settle = [];
        const wrapper = mountComposer({
            allowNotes: true,
            onSend: (_, waitUntil) => waitUntil(new Promise((resolve, reject) => settle.push({ resolve, reject }))),
        });
        const input = wrapper.get('textarea');
        await wrapper.get('[aria-label="Internal note"]').trigger('click');
        await input.setValue('First note');
        await input.trigger('keydown', { key: 'Enter' });
        await input.setValue('Newer text');
        settle[0].reject(new Error('refused'));
        await flushPromises();
        expect(input.element.value).toBe('Newer text');
        expect(wrapper.get('[role="alert"]').text()).toContain('First note');
        // Long refused text scrolls in its own box, so the input stays on screen.
        expect(wrapper.get('[data-testid="esc-chat-unsent"]').classes()).toEqual(
            expect.arrayContaining(['max-h-24', 'overflow-y-auto']),
        );

        await input.trigger('keydown', { key: 'Enter' });
        settle[1].resolve();
        await flushPromises();
        expect(input.element.value).toBe('First note');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('send').map(([p]) => [p.body, p.is_internal_note])).toEqual([
            ['First note', true],
            ['Newer text', false],
            ['First note', true],
        ]);
        wrapper.unmount();
    });

    it.each([false, true])('preserves newer chat text if a send finishes late (switch=%s)', async (change) => {
        let finish;
        vi.stubGlobal(
            'fetch',
            vi.fn(
                () =>
                    new Promise((resolve) => {
                        finish = resolve;
                    }),
            ),
        );
        const wrapper = mountComposer({ sessionId: 1, sendEndpoint: '/messages' });
        try {
            const input = () => wrapper.get('textarea');
            await input().setValue('Sending');
            await input().trigger('keydown', { key: 'Enter' });
            if (change) {
                await wrapper.setProps({ sessionId: 2 });
                expect(input().element.value).toBe('');
            }
            await input().setValue('Next');
            finish({ ok: true });
            await wrapper.vm.$nextTick();
            await wrapper.vm.$nextTick();
            expect(input().element.value).toBe('Next');
            expect(wrapper.get('button[aria-label="Send message"]').element.disabled).toBe(false);
        } finally {
            wrapper.unmount();
            vi.unstubAllGlobals();
        }
    });

    it('keeps the unsent text, mode and refused message of each session', async () => {
        const settle = [];
        const wrapper = mountComposer({
            draftKey: 'chat-1',
            allowNotes: true,
            onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => settle.push(reject))),
        });
        const input = () => wrapper.get('textarea');
        const note = () => wrapper.get('[aria-label="Internal note"]');
        await note().trigger('click');
        await input().setValue('Note for one');
        await wrapper.setProps({ draftKey: 'chat-2' });
        expect(input().element.value).toBe('');
        expect(note().classes().join(' ')).not.toContain('yellow');

        await input().setValue('Line for two');
        await input().trigger('keydown', { key: 'Enter' });
        await wrapper.setProps({ draftKey: 'chat-1' });
        expect(input().element.value).toBe('Note for one');
        expect(note().classes().join(' ')).toContain('yellow');
        settle[0](new Error('refused'));
        await flushPromises();
        expect(input().element.value).toBe('Note for one');
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);

        await wrapper.setProps({ draftKey: 'chat-2' });
        expect(input().element.value).toBe('Line for two');
        expect(wrapper.find('[role="alert"]').exists()).toBe(true);
        wrapper.unmount();
    });

    it('puts a refused message back when the agent has already returned to its chat', async () => {
        let refuse;
        const wrapper = mountComposer({
            draftKey: 'chat-1',
            onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => (refuse = reject))),
        });
        const input = () => wrapper.get('textarea');
        await input().setValue('There and back');
        await input().trigger('keydown', { key: 'Enter' });
        await wrapper.setProps({ draftKey: 'chat-2' });
        await wrapper.setProps({ draftKey: 'chat-1' });
        refuse(new Error('refused'));
        await flushPromises();
        expect(input().element.value).toBe('There and back');
        wrapper.unmount();
    });

    it.each(['mode', 'composition', 'change'])(
        'does not put a refused reply into a note in progress (%s)',
        async (state) => {
            let refuse;
            const wrapper = mountComposer({
                allowNotes: true,
                onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => (refuse = reject))),
            });
            const input = wrapper.get('textarea');
            await input.setValue('Public reply');
            await input.trigger('keydown', { key: 'Enter' });
            if (state === 'mode') await wrapper.get('[aria-label="Internal note"]').trigger('click');
            else await input.trigger('compositionstart');
            refuse(new Error('refused'));
            await flushPromises();
            expect(input.element.value).toBe('');
            expect(wrapper.get('[role="alert"]').text()).toContain('Public reply');

            if (state === 'mode') {
                expect(input.attributes('placeholder')).toBe('Write an internal note...');
                await wrapper.findAll('button')[0].trigger('click');
            } else {
                // Nothing was committed, so the box is free again.
                await input.trigger(state === 'change' ? 'change' : 'compositionend');
            }
            await flushPromises();
            expect(input.element.value).toBe('Public reply');
            wrapper.unmount();
        },
    );

    it('keeps input that is committed late with its own chat and mode', async () => {
        const wrapper = mountComposer({ sessionId: 1, allowNotes: true });
        await wrapper.get('[aria-label="Internal note"]').trigger('click');
        const first = wrapper.get('textarea');
        await first.trigger('compositionstart');
        first.element.value = 'Internal';
        await wrapper.setProps({ sessionId: 2 });
        await first.trigger('compositionend');
        expect(wrapper.get('textarea').element.value).toBe('');
        await wrapper.get('textarea').trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('send')).toBeUndefined();
        wrapper.unmount();
    });

    it('keeps text from an open input method when the chat is left', async () => {
        const wrapper = mountComposer({ draftKey: 'chat-1' });
        await wrapper.get('textarea').trigger('compositionstart');
        wrapper.get('textarea').element.value = 'こんにちは';
        await wrapper.setProps({ draftKey: 'chat-2' });
        expect(wrapper.get('textarea').element.value).toBe('');
        await wrapper.setProps({ draftKey: 'chat-1' });
        expect(wrapper.get('textarea').element.value).toBe('こんにちは');
        wrapper.unmount();
    });

    it('keeps unsent and refused text when the page is opened again', async () => {
        let refuse;
        const props = {
            draftKey: 'chat-1',
            onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => (refuse = reject))),
        };
        let wrapper = mountComposer(props);
        await wrapper.get('textarea').setValue('Refused');
        await wrapper.get('textarea').trigger('keydown', { key: 'Enter' });
        await wrapper.get('textarea').setValue('Unsent');
        wrapper.unmount();
        refuse(new Error('refused'));
        await flushPromises();
        wrapper = mountComposer(props);
        expect(wrapper.get('textarea').element.value).toBe('Unsent');
        expect(wrapper.get('[role="alert"]').text()).toContain('Refused');
        wrapper.unmount();

        // Without any key the next composer may be for another chat.
        wrapper = mountComposer();
        await wrapper.get('textarea').setValue('Whose is this?');
        wrapper.unmount();
        wrapper = mountComposer();
        expect(wrapper.get('textarea').element.value).toBe('');
        wrapper.unmount();
    });

    it.each(['allowNotes', 'allowAttachments'])('keeps a draft aside while %s is off', async (ability) => {
        const note = ability === 'allowNotes';
        const draft = { body: 'Kept', files: note ? [] : [new window.File(['x'], 'a.txt')], isNote: note };
        keptDrafts.set('chat-1', reactive({ ...draft, failed: false, unsent: [], sending: 0 }));
        const wrapper = mountComposer({ draftKey: 'chat-1', [ability]: false });
        const input = wrapper.get('textarea');
        expect(input.element.value).toBe('');
        expect(wrapper.get('[role="alert"]').text()).toContain('Kept');
        await input.setValue('Public');
        await input.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(wrapper.emitted('send').map(([p]) => p)).toEqual([
            { body: 'Public', is_internal_note: false, attachments: [] },
        ]);
        await wrapper.setProps({ [ability]: true });
        expect(input.element.value).toBe('Kept');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('send')[1][0]).toMatchObject({ body: 'Kept', is_internal_note: note });
        expect(wrapper.emitted('send')[1][0].attachments).toHaveLength(note ? 0 : 1);
        wrapper.unmount();
    });

    it('does not send an input method note as a reply when notes are turned off meanwhile', async () => {
        const wrapper = mountComposer({ allowNotes: true });
        const input = wrapper.get('textarea');
        await wrapper.get('[aria-label="Internal note"]').trigger('click');
        await input.trigger('compositionstart');
        input.element.value = 'Internal';
        await wrapper.setProps({ allowNotes: false });
        await input.trigger('compositionend');
        await input.trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('send')).toBeUndefined();
        expect(wrapper.get('[role="alert"]').text()).toContain('Internal');
        wrapper.unmount();
    });

    it('keeps only chats with something unfinished', async () => {
        let done;
        const props = {
            draftKey: 'chat-1',
            onSend: (_, waitUntil) => waitUntil(new Promise((resolve) => (done = resolve))),
        };
        mountComposer(props).unmount();
        expect(keptDrafts.size).toBe(0);
        const wrapper = mountComposer(props);
        await wrapper.get('textarea').setValue('On its way');
        await wrapper.get('textarea').trigger('keydown', { key: 'Enter' });
        wrapper.unmount();
        expect(keptDrafts.size).toBe(1);
        done();
        await flushPromises();
        expect(keptDrafts.size).toBe(0);
    });

    it('offers a refused message while a newer one is still being sent, and drops the alert with it', async () => {
        const settle = [];
        const wrapper = mountComposer({
            onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => settle.push(reject))),
        });
        const input = wrapper.get('textarea');
        const alert = () => wrapper.find('[role="alert"]').exists();
        await input.setValue('First');
        await input.trigger('keydown', { key: 'Enter' });
        await input.setValue('Second');
        settle[0](new Error('refused'));
        await flushPromises();
        await input.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(input.element.value).toBe('First');
        expect(alert()).toBe(true);
        await input.setValue('');
        await input.setValue('Something else');
        expect(alert()).toBe(false);
        wrapper.unmount();
    });

    it('keeps text committed by an input method ahead of a refused reply', async () => {
        let refuse;
        const wrapper = mountComposer({
            onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => (refuse = reject))),
        });
        const input = wrapper.get('textarea');
        await input.setValue('First');
        await input.trigger('keydown', { key: 'Enter' });
        await input.trigger('compositionstart');
        input.element.value = 'こんにちは';
        refuse(new Error('refused'));
        await flushPromises();
        await input.trigger('compositionend');
        expect(input.element.value).toBe('こんにちは');
        expect(wrapper.get('[role="alert"]').text()).toContain('First');
        wrapper.unmount();
    });

    it.each(['text', 'file'])('puts a refused message back when the %s in the box is removed', async (kind) => {
        let refuse;
        const wrapper = mountComposer({
            onSend: (_, waitUntil) => waitUntil(new Promise((_resolve, reject) => (refuse = reject))),
        });
        const click = vi.spyOn(window.HTMLInputElement.prototype, 'click').mockImplementation(function () {
            Object.defineProperty(this, 'files', { value: [new window.File(['abc'], 'test.txt')] });
            this.dispatchEvent(new window.Event('change'));
        });
        try {
            const input = wrapper.get('textarea');
            const attach = () => wrapper.get('button[aria-label="Attach file"]').trigger('click');
            await attach();
            await input.setValue('First');
            await input.trigger('keydown', { key: 'Enter' });
            if (kind === 'text') await input.setValue('Second');
            else await attach();
            refuse(new Error('refused'));
            await flushPromises();
            expect(input.element.value).toBe(kind === 'text' ? 'Second' : '');

            if (kind === 'text') await input.setValue('');
            else await wrapper.get('button[aria-label="Remove attachment"]').trigger('click');
            expect(input.element.value).toBe('First');
            expect(wrapper.findAll('button[aria-label="Remove attachment"]')).toHaveLength(1);
        } finally {
            click.mockRestore();
            wrapper.unmount();
        }
    });

    it('uses multipart for files and JSON for text-only messages', async () => {
        const request = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', request);
        const wrapper = mountComposer({ sendEndpoint: '/messages' });
        const click = vi.spyOn(window.HTMLInputElement.prototype, 'click').mockImplementation(function () {
            Object.defineProperty(this, 'files', { value: [new window.File(['abc'], 'test.txt')] });
            this.dispatchEvent(new window.Event('change'));
        });
        try {
            await wrapper.get('button[aria-label="Attach file"]').trigger('click');
            await wrapper.get('textarea').setValue('See attached');
            await wrapper.get('textarea').trigger('keydown', { key: 'Enter' });
            await wrapper.vm.$nextTick();
            const { body, headers } = request.mock.calls[0][1];
            expect(body.get('attachments[]').name).toBe('test.txt');
            expect(body.get('attachments[]').size).toBe(3);
            expect(body.get('body')).toBe('See attached');
            expect(headers['Content-Type']).toBeUndefined();
            await wrapper.get('textarea').setValue('And this');
            await wrapper.get('textarea').trigger('keydown', { key: 'Enter' });
            expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({ body: 'And this', attachments: [] });
        } finally {
            click.mockRestore();
            wrapper.unmount();
            vi.unstubAllGlobals();
        }
    });

    it('marks every chat control as a non-submit button for embedded forms', () => {
        const wrapper = mountComposer({ allowNotes: true });
        const controls = wrapper.findAll('button');
        expect(controls.length).toBeGreaterThanOrEqual(4);
        for (const control of controls) expect(control.attributes('type')).toBe('button');
    });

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
