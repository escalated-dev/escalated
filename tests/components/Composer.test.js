import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createBlock, nextTick, openBlock } from 'vue';
import Composer from '../../src/components/Composer.vue';
import { keptDrafts } from '../../src/components/ComposerBox.vue';
import { clearToasts, useAgentToasts } from '../../src/composables/useAgentToasts';

const post = vi.fn();

vi.mock('@inertiajs/vue3', () => ({
    router: { post: (...args) => post(...args) },
}));

vi.mock('../../src/composables/useMentions', async () => {
    const { ref } = await import('vue');
    return {
        useMentions: () => ({
            suggestions: ref([]),
            isActive: ref(false),
            loading: ref(false),
            pending: ref(false),
            onTextChange: () => {},
            insertMention: (body) => body,
            close: () => {},
        }),
    };
});

let wrapper;

function mountComposer(props = {}) {
    wrapper = mount(Composer, {
        props: {
            replyAction: '/reply',
            noteAction: '/note',
            statusAction: '/status',
            draftKey: 'ESC-1',
            ...props,
        },
        attachTo: document.body,
    });
    return wrapper;
}

beforeEach(() => {
    keptDrafts.clear();
    clearToasts();
    post.mockReset();
    window.localStorage.clear();
});

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.useRealTimers();
});

const input = () => wrapper.get('[data-testid="esc-composer-input"]');

describe('Composer', () => {
    it('flushes edits to the original ticket even before autosave fires', async () => {
        vi.useFakeTimers();
        window.localStorage.setItem('escalated-draft:ESC-2:reply', 'Other draft');
        mountComposer();
        await input().setValue('Still editing');
        await wrapper.setProps({ draftKey: 'ESC-2' });
        vi.advanceTimersByTime(600);
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBe('Still editing');
        expect(input().element.value).toBe('Other draft');
        expect(window.localStorage.getItem('escalated-draft:ESC-2:reply')).toBe('Other draft');
    });

    it('restores text on host mode changes even without a local storage key', async () => {
        mountComposer({ draftKey: '' });
        await input().setValue('Visible reply');
        await wrapper.get('[data-testid="esc-composer-reply-tab"]').trigger('click');
        expect(input().element.value).toBe('Visible reply');
        await wrapper.setProps({ mode: 'note' });
        expect(input().element.value).toBe('');
        await input().setValue('My internal note');
        await wrapper.setProps({ mode: 'reply' });
        expect(input().element.value).toBe('Visible reply');
        await wrapper.setProps({ notesOnly: true });
        expect(input().element.value).toBe('My internal note');
        expect(wrapper.emitted('update:mode')).toBeUndefined();
    });

    it('changes the ticket and mode together without writing the outgoing draft into the new ticket', async () => {
        mountComposer();
        await input().setValue('Old reply');
        await wrapper.setProps({ mode: 'note', draftKey: 'ESC-2' });
        expect(input().element.value).toBe('');
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBe('Old reply');
        expect(window.localStorage.getItem('escalated-draft:ESC-2:reply')).toBeNull();
    });

    it('saves the outgoing draft to its own ticket when a host template binds the mode first', async () => {
        window.localStorage.setItem('escalated-draft:ESC-2:note', 'Saved note');
        // What a template with `:mode` before `:draft-key` compiles to (8: only the listed props change, in order).
        const Host = {
            props: ['mode', 'ticket'],
            render() {
                const props = { mode: this.mode, 'reply-action': '/reply', 'note-action': '/note' };
                return (
                    openBlock(),
                    createBlock(Composer, { ...props, 'draft-key': this.ticket }, null, 8, ['mode', 'draft-key'])
                );
            },
        };
        wrapper = mount(Host, { props: { mode: 'note', ticket: 'ESC-1' } });
        await input().setValue('Unsaved note');
        await wrapper.setProps({ mode: 'reply', ticket: 'ESC-2' });
        expect(input().element.value).toBe('');
        expect(window.localStorage.getItem('escalated-draft:ESC-1:note')).toBe('Unsaved note');
        expect(window.localStorage.getItem('escalated-draft:ESC-2:note')).toBe('Saved note');
    });

    it.each([
        ['both URLs', { replyAction: '/other/reply', noteAction: '/other/note' }],
        ['the reply URL', { replyAction: '/other/reply' }],
        ['the note URL', { noteAction: '/other/note' }],
    ])('carries nothing to another ticket when no draft key is set and %s changed', async (_, actions) => {
        mountComposer({ draftKey: undefined });
        await input().setValue('Reply for the first ticket');
        await input().trigger('paste', { clipboardData: { files: [new window.File(['x'], 'first.log')] } });
        await wrapper.setProps({ mode: 'note' });
        await input().setValue('Note for the first ticket');
        await wrapper.setProps(actions);
        expect(input().element.value).toBe('');
        await wrapper.setProps({ mode: 'reply' });
        expect(input().element.value).toBe('');
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);
        expect(window.localStorage.length).toBe(0);
    });

    it('follows a draft that another tab changed or sent meanwhile', async () => {
        const key = 'escalated-draft:ESC-1:reply';
        mountComposer();
        await input().setValue('Old reply');
        await wrapper.setProps({ mode: 'note' });
        window.localStorage.setItem(key, 'Newer reply');
        await wrapper.setProps({ mode: 'reply' });
        expect(input().element.value).toBe('Newer reply');

        // Leaving without an edit writes nothing back.
        window.localStorage.removeItem(key);
        await wrapper.setProps({ mode: 'note' });
        expect(window.localStorage.getItem(key)).toBeNull();
        await wrapper.setProps({ mode: 'reply' });
        expect(input().element.value).toBe('');
    });

    it.each([false, true])(
        'clears a sent reply with files after the agent left and came back (new files=%s)',
        async (added) => {
            const paste = (name) =>
                input().trigger('paste', { clipboardData: { files: [new window.File(['x'], name)] } });
            mountComposer();
            await input().setValue('See attached');
            await paste('trace.log');
            await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
            await wrapper.setProps({ draftKey: 'ESC-2' });
            await wrapper.setProps({ draftKey: 'ESC-1' });
            expect(input().element.value).toBe('See attached');
            if (added) await paste('another.log');
            post.mock.calls[0][2].onSuccess({});
            await nextTick();
            expect(input().element.value).toBe('');
            expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBeNull();
            const list = wrapper.find('[data-testid="esc-composer-files"]');
            expect(list.exists() ? list.text() : '').toEqual(added ? expect.stringContaining('another.log') : '');
        },
    );

    it('never sends while the agent is committing an input method candidate', async () => {
        mountComposer();
        await input().setValue('こんにちは');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true, isComposing: true });
        expect(post).not.toHaveBeenCalled();
    });

    it('keeps the draft and skips resolving when a redirect reports a failure', async () => {
        mountComposer();
        await input().setValue('Keep this reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true });
        post.mock.calls[0][2].onSuccess({ props: { flash: { error: 'Ticket is closed' } } });
        await nextTick();
        expect(post).toHaveBeenCalledTimes(1);
        expect(input().element.value).toBe('Keep this reply');
        expect(wrapper.text()).toContain('Ticket is closed');
        expect(wrapper.emitted('sent')).toBeUndefined();
    });

    it.each(['text', 'mode', 'ticket'])('reports a refused send after a change of %s', async (change) => {
        mountComposer();
        await input().setValue('Original reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        if (change === 'text') await input().setValue('Original reply, and more');
        if (change === 'mode') await wrapper.setProps({ mode: 'note' });
        if (change === 'ticket') await wrapper.setProps({ draftKey: 'ESC-2' });
        post.mock.calls[0][2].onError({ body: ['The reply is too long.'] });
        await nextTick();
        expect(useAgentToasts().toasts.value).toMatchObject([{ message: 'The reply is too long.', tone: 'error' }]);
        expect(wrapper.find('[data-testid="esc-composer-error"]').exists()).toBe(false);
    });

    it.each([false, true])('clears a sent reply with files from the other tab (left the ticket=%s)', async (left) => {
        const paste = (name) => input().trigger('paste', { clipboardData: { files: [new window.File(['x'], name)] } });
        mountComposer();
        await input().setValue('See attached');
        await paste('trace.log');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        if (left) {
            await wrapper.setProps({ draftKey: 'ESC-2' });
            await wrapper.setProps({ draftKey: 'ESC-1' });
        }
        await paste('another.log');
        await wrapper.setProps({ mode: 'note' });
        post.mock.calls[0][2].onSuccess({});
        await wrapper.setProps({ mode: 'reply' });
        expect(input().element.value).toBe('');
        const list = wrapper.get('[data-testid="esc-composer-files"]').text();
        expect(list).toContain('another.log');
        expect(list).not.toContain('trace.log');
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBeNull();
    });

    it.each([true, false])('takes the sent files out of a follow-up only when the send worked (ok=%s)', async (ok) => {
        mountComposer();
        await input().setValue('Original reply');
        await input().trigger('paste', { clipboardData: { files: [new window.File(['x'], 'trace.log')] } });
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        await input().setValue('One more thing');
        if (ok) post.mock.calls[0][2].onSuccess({});
        else post.mock.calls[0][2].onError({});
        await nextTick();
        expect(input().element.value).toBe('One more thing');
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(!ok);
    });

    it('keeps late input, files and a send in progress with the ticket they belong to', async () => {
        mountComposer({ mode: 'note' });
        const first = input();
        await first.setValue('Internal');
        await first.trigger('paste', { clipboardData: { files: [new window.File(['x'], 'trace.log')] } });
        await first.trigger('compositionstart');
        first.element.value = 'Internal note';
        await wrapper.setProps({ draftKey: 'ESC-2', mode: 'reply' });
        await first.trigger('compositionend');
        expect(input().element.value).toBe('');
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);

        await input().setValue('Public');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        post.mock.calls[0][2].onStart();
        await wrapper.setProps({ draftKey: 'ESC-1', mode: 'note' });
        expect(wrapper.get('[data-testid="esc-composer-files"]').text()).toContain('trace.log');
        expect(wrapper.get('[data-testid="esc-composer-send"]').element.disabled).toBe(false);

        // The same after the page was left and opened again.
        wrapper.unmount();
        mountComposer({ draftKey: 'ESC-2' });
        expect(input().element.value).toBe('Public');
        expect(wrapper.get('[data-testid="esc-composer-send"]').element.disabled).toBe(true);
        post.mock.calls[0][2].onSuccess({});
        post.mock.calls[0][2].onFinish();
        await nextTick();
        expect(input().element.value).toBe('');
        expect(window.localStorage.getItem('escalated-draft:ESC-2:reply')).toBeNull();
    });

    it.each([
        ['the mode changes', { mode: 'note' }, { mode: 'reply' }, 'reply'],
        ['replies become allowed', { notesOnly: true }, { notesOnly: false }, 'note'],
    ])('never moves a note from an input method into the reply when %s', async (_, props, change, mode) => {
        mountComposer(props);
        await input().trigger('compositionstart');
        input().element.value = 'Internal';
        await wrapper.setProps(change);
        await input().trigger('compositionend');
        await nextTick();
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-mode')).toBe(mode);
        expect(input().element.value).toBe(mode === 'note' ? 'Internal' : '');
        await wrapper.get(`[data-testid="esc-composer-${mode === 'note' ? 'reply' : 'note'}-tab"]`).trigger('click');
        expect(input().element.value).toBe(mode === 'note' ? '' : 'Internal');
    });

    it('forgets a mode change that was taken back while an input method is open', async () => {
        mountComposer({ mode: 'note' });
        await input().trigger('compositionstart');
        await wrapper.setProps({ mode: 'reply' });
        await wrapper.setProps({ mode: 'note' });
        input().element.value = 'Internal';
        await input().trigger('compositionend');
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-mode')).toBe('note');
        expect(input().element.value).toBe('Internal');
    });

    it('keeps the text and files of a saved draft when storage cannot be read', async () => {
        vi.useFakeTimers();
        mountComposer();
        await input().setValue('See attached');
        await input().trigger('paste', { clipboardData: { files: [new window.File(['x'], 'trace.log')] } });
        vi.advanceTimersByTime(600);
        const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
            throw new Error('Unavailable');
        });
        try {
            await wrapper.setProps({ mode: 'note' });
            await wrapper.setProps({ mode: 'reply' });
            expect(input().element.value).toBe('See attached');
            expect(wrapper.get('[data-testid="esc-composer-files"]').text()).toContain('trace.log');
        } finally {
            blocked.mockRestore();
        }
    });

    it('keeps the files of a draft aside while the backend takes none', async () => {
        const list = () => wrapper.find('[data-testid="esc-composer-files"]');
        mountComposer();
        await input().setValue('Just text');
        await input().trigger('paste', { clipboardData: { files: [new window.File(['x'], 'trace.log')] } });
        await wrapper.setProps({ attachmentsEnabled: false });
        expect(list().exists()).toBe(false);
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        expect(post.mock.calls[0][1]).not.toHaveProperty('attachments');
        post.mock.calls[0][2].onSuccess({});
        await nextTick();
        expect(input().element.value).toBe('');
        expect(wrapper.find('[data-testid="esc-composer-discard"]').exists()).toBe(false);
        await wrapper.setProps({ attachmentsEnabled: true });
        expect(list().text()).toContain('trace.log');
    });

    it('takes no files when the backend stores none', async () => {
        mountComposer({ attachmentsEnabled: false });
        expect(wrapper.find('input[type="file"]').exists()).toBe(false);
        expect(wrapper.find('[aria-label="Attach files"]').exists()).toBe(false);
        const files = [new window.File(['x'], 'trace.log')];
        const send = (type, data) => {
            const event = Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), data);
            input().element.dispatchEvent(event);
            return event.defaultPrevented;
        };
        // The browser must not open a dropped file in place of the page.
        expect(send('dragover', { dataTransfer: { types: ['Files'] } })).toBe(true);
        await nextTick();
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-dragging')).toBeUndefined();
        expect(send('drop', { dataTransfer: { types: ['Files'], files } })).toBe(true);
        // Spreadsheet cells come as text and a picture: the browser still pastes the text.
        expect(send('paste', { clipboardData: { files } })).toBe(false);
        await input().setValue('Just text');
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        expect(post.mock.calls[0][1]).toEqual({ body: 'Just text', is_internal_note: false });
        post.mock.calls[0][2].onSuccess({});
        await nextTick();
        expect(input().element.value).toBe('');
    });

    it('keeps text from an open input method when the box closes', async () => {
        mountComposer();
        await input().trigger('compositionstart');
        input().element.value = 'こんにちは';
        wrapper.unmount();
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBe('こんにちは');
        keptDrafts.clear();
        mountComposer();
        expect(input().element.value).toBe('こんにちは');
    });

    it('switches mode when an input method finishes with a change event', async () => {
        mountComposer({ mode: 'note' });
        await input().trigger('compositionstart');
        input().element.value = 'Internal';
        await wrapper.setProps({ mode: 'reply' });
        await input().trigger('change');
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-mode')).toBe('reply');
        expect(input().element.value).toBe('');
        await wrapper.get('[data-testid="esc-composer-note-tab"]').trigger('click');
        expect(input().element.value).toBe('Internal');
    });

    it('keeps a note in progress a note when replies become allowed', async () => {
        mountComposer({ notesOnly: true });
        await input().setValue('Internal');
        await wrapper.setProps({ notesOnly: false });
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-mode')).toBe('note');
    });

    it('drops the files of a draft that was replaced elsewhere', async () => {
        mountComposer();
        await input().setValue('See attached');
        await input().trigger('paste', { clipboardData: { files: [new window.File(['x'], 'trace.log')] } });
        wrapper.unmount();
        window.localStorage.setItem('escalated-draft:ESC-1:reply', 'Another reply');
        mountComposer();
        expect(input().element.value).toBe('Another reply');
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);
    });

    it('does not bring back an older saved text after the newer one was sent', async () => {
        vi.useFakeTimers();
        mountComposer();
        await input().setValue('First');
        vi.advanceTimersByTime(600);
        const real = window.localStorage;
        const full = vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
            getItem: (key) => real.getItem(key),
            removeItem: (key) => real.removeItem(key),
            setItem: () => {
                throw new Error('Full');
            },
        });
        try {
            await input().setValue('First and second');
            await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
            expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBe('First');
            post.mock.calls[0][2].onSuccess({});
        } finally {
            full.mockRestore();
        }
        wrapper.unmount();
        mountComposer();
        expect(input().element.value).toBe('');
    });

    it('can send again after a host prevented the visit, and keeps only unfinished tickets', async () => {
        mountComposer();
        wrapper.unmount();
        expect(keptDrafts.size).toBe(0);
        mountComposer();
        await input().setValue('Reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        expect(post).toHaveBeenCalledTimes(2);
        const visit = post.mock.calls[1][2];
        visit.onStart();
        wrapper.unmount();
        expect(keptDrafts.size).toBe(1);
        visit.onSuccess({});
        visit.onFinish();
        expect(keptDrafts.size).toBe(0);
        mountComposer();
    });

    it('resolves the original ticket without clearing another ticket when a send finishes late', async () => {
        mountComposer();
        await input().setValue('Original reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true });
        await wrapper.setProps({ draftKey: 'ESC-2', replyAction: '/other/reply', statusAction: '/other/status' });
        await input().setValue('New ticket');
        post.mock.calls[0][2].onSuccess({});
        await nextTick();
        expect(input().element.value).toBe('New ticket');
        expect(post.mock.calls[1][0]).toBe('/status');
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBeNull();
        expect(wrapper.emitted('sent')).toBeUndefined();
    });
    it('does not erase a follow-up started before the first response arrived', async () => {
        mountComposer();
        await input().setValue('Original reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        await input().setValue('One more thing');
        post.mock.calls[0][2].onSuccess({});
        await nextTick();
        expect(input().element.value).toBe('One more thing');
    });
    it('clears the sent reply and preserves the note now in progress', async () => {
        mountComposer();
        await input().setValue('Original reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        await wrapper.setProps({ mode: 'note' });
        await input().setValue('New note');
        post.mock.calls[0][2].onSuccess({});
        await nextTick();
        expect(input().element.value).toBe('New note');
        await wrapper.setProps({ mode: 'reply' });
        expect(input().element.value).toBe('');
    });

    it('does not claim to save when storage is blocked', async () => {
        vi.useFakeTimers();
        const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
            throw new Error('Unavailable');
        });
        try {
            mountComposer();
            await input().setValue('Keep me');
            vi.advanceTimersByTime(600);
            await nextTick();
            expect(wrapper.text()).not.toContain('Draft saved');
            expect(input().element.value).toBe('Keep me');
        } finally {
            blocked.mockRestore();
        }
    });

    it('moves tab focus and restores the selected draft with arrow and Home keys', async () => {
        mountComposer();
        await input().setValue('Reply draft');
        const [reply, note] = wrapper.findAll('[role="tab"]');
        expect(note.element.tabIndex).toBe(-1);
        await reply.trigger('keydown', { key: 'ArrowRight' });
        expect(document.activeElement).toBe(note.element);
        expect(input().element.value).toBe('');
        await note.trigger('keydown', { key: 'Home' });
        expect(document.activeElement).toBe(reply.element);
        expect(input().element.value).toBe('Reply draft');
    });

    it('posts a reply to the reply action', async () => {
        mountComposer();
        await input().setValue('Thanks, looking into it.');
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        expect(post).toHaveBeenCalledWith(
            '/reply',
            { body: 'Thanks, looking into it.', is_internal_note: false, attachments: [] },
            expect.any(Object),
        );
    });

    it('switches to an internal note with an amber cue and posts to the note action', async () => {
        mountComposer();
        expect(wrapper.find('[data-testid="esc-composer-note-cue"]').exists()).toBe(false);
        await wrapper.get('[data-testid="esc-composer-note-tab"]').trigger('click');
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-mode')).toBe('note');
        expect(wrapper.get('[data-testid="esc-composer-note-cue"]').text()).toContain('Only agents');
        await input().setValue('Checking the export queue.');
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        expect(post).toHaveBeenCalledWith(
            '/note',
            expect.objectContaining({ body: 'Checking the export queue.', is_internal_note: true }),
            expect.any(Object),
        );
    });

    it('offers internal notes only to light agents', () => {
        mountComposer({ notesOnly: true });
        expect(wrapper.find('[data-testid="esc-composer-reply-tab"]').exists()).toBe(false);
        expect(wrapper.get('[data-testid="esc-composer"]').attributes('data-mode')).toBe('note');
        expect(wrapper.find('[data-testid="esc-composer-send-menu"]').exists()).toBe(false);
    });

    it('does not send an empty message', async () => {
        mountComposer();
        expect(wrapper.get('[data-testid="esc-composer-send"]').attributes('disabled')).toBeDefined();
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        expect(post).not.toHaveBeenCalled();
    });

    it('sends and then resolves from the split button menu', async () => {
        post.mockImplementation((url, data, options) => options?.onSuccess?.());
        mountComposer();
        await input().setValue('Fixed now.');
        await wrapper.get('[data-testid="esc-composer-send-menu"]').trigger('click');
        const resolve = wrapper.findAll('[role="menuitem"]').find((item) => item.text().startsWith('Send and resolve'));
        await resolve.trigger('click');
        expect(post.mock.calls[0][0]).toBe('/reply');
        expect(post.mock.calls[1]).toEqual(['/status', { status: 'resolved' }, expect.any(Object)]);
    });

    it('sends and sets waiting on customer', async () => {
        post.mockImplementation((url, data, options) => options?.onSuccess?.());
        mountComposer();
        await input().setValue('Could you send a screenshot?');
        await wrapper.get('[data-testid="esc-composer-send-menu"]').trigger('click');
        await wrapper.findAll('[role="menuitem"]')[0].trigger('click');
        expect(post.mock.calls[1]).toEqual(['/status', { status: 'waiting_on_customer' }, expect.any(Object)]);
    });

    it('sends with Ctrl Enter', async () => {
        mountComposer();
        await input().setValue('Quick reply');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true });
        expect(post).toHaveBeenCalledWith('/reply', expect.anything(), expect.any(Object));
    });

    it('autosaves a draft per ticket and mode, restores it, and clears it once sent', async () => {
        vi.useFakeTimers();
        mountComposer();
        await input().setValue('Half-written reply');
        vi.advanceTimersByTime(600);
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBe('Half-written reply');
        await nextTick();
        expect(wrapper.get('[data-testid="esc-composer-draft"]').text()).toBe('Draft saved');

        wrapper.unmount();
        mountComposer();
        expect(input().element.value).toBe('Half-written reply');

        wrapper.unmount();
        mountComposer({ draftKey: 'ESC-2' });
        expect(input().element.value).toBe('');

        wrapper.unmount();
        post.mockImplementation((url, data, options) => options?.onSuccess?.());
        mountComposer();
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBeNull();
    });

    it('keeps reply and note drafts apart', async () => {
        vi.useFakeTimers();
        mountComposer();
        await input().setValue('Reply text');
        vi.advanceTimersByTime(600);
        await wrapper.get('[data-testid="esc-composer-note-tab"]').trigger('click');
        expect(input().element.value).toBe('');
        await input().setValue('Note text');
        vi.advanceTimersByTime(600);
        await wrapper.get('[data-testid="esc-composer-reply-tab"]').trigger('click');
        expect(input().element.value).toBe('Reply text');
    });

    it('wraps the selection in bold', async () => {
        mountComposer();
        await input().setValue('make this bold');
        input().element.setSelectionRange(5, 9);
        await wrapper.get('button[aria-label="Bold"]').trigger('click');
        expect(input().element.value).toBe('make <strong>this</strong> bold');
    });

    it('inserts a canned response', async () => {
        mountComposer({ cannedResponses: [{ id: 1, title: 'Greeting', body: 'Hi there,' }] });
        await wrapper.get('[data-testid="esc-composer-canned"]').trigger('click');
        await wrapper
            .findAll('[role="menuitem"]')
            .find((item) => item.text() === 'Greeting')
            .trigger('click');
        expect(input().element.value).toBe('Hi there,');
    });

    it('lists attached files and lets them be removed', async () => {
        mountComposer();
        const file = new window.File(['x'], 'error-export.png', { type: 'image/png' });
        const fileInput = wrapper.get('input[type="file"]');
        Object.defineProperty(fileInput.element, 'files', { value: [file], configurable: true });
        await fileInput.trigger('change');
        expect(wrapper.get('[data-testid="esc-composer-files"]').text()).toContain('error-export.png');
        await wrapper.get('button[aria-label="Remove error-export.png"]').trigger('click');
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);
    });

    it('uses an AA placeholder colour and shows focus on the whole box', () => {
        mountComposer();
        expect(input().classes()).toContain('placeholder-[var(--esc-panel-text-tertiary)]');
        const box = wrapper.get('[data-testid="esc-composer"]');
        expect(box.classes()).toContain('focus-within:border-[var(--esc-panel-accent)]');
    });

    it('tints the focus border amber on an internal note', async () => {
        mountComposer({ mode: 'note' });
        const box = wrapper.get('[data-testid="esc-composer"]');
        expect(box.classes()).toContain('focus-within:border-[var(--esc-panel-note-text)]');
    });

    it('confirms a sent reply when the backend sends no flash', async () => {
        post.mockImplementation((url, data, options) => {
            options.onSuccess({ props: {} });
            options.onFinish?.();
        });
        mountComposer();
        await input().setValue('Done.');
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        expect(useAgentToasts().toasts.value.map((t) => t.message)).toEqual(['Reply sent']);
    });

    it('keeps the text and says why when the send is rejected', async () => {
        post.mockImplementation((url, data, options) => {
            options.onError({ body: 'The body may not be greater than 10000 characters.' });
            options.onFinish?.();
        });
        mountComposer();
        await input().setValue('Too long');
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        const error = wrapper.get('[data-testid="esc-composer-error"]');
        expect(error.attributes('role')).toBe('alert');
        expect(error.text()).toContain('The body may not be greater than 10000 characters.');
        expect(input().element.value).toBe('Too long');
        await input().setValue('Shorter');
        expect(wrapper.find('[data-testid="esc-composer-error"]').exists()).toBe(false);
    });

    it('shows that it is sending', async () => {
        post.mockImplementation((url, data, options) => options.onStart());
        mountComposer();
        await input().setValue('Hello');
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        const send = wrapper.get('[data-testid="esc-composer-send"]');
        expect(send.attributes('aria-busy')).toBe('true');
        expect(send.text()).toContain('Sending');
    });
});

describe('Composer when idle and in use', () => {
    const box = () => wrapper.get('[data-testid="esc-composer"]');
    const toolbar = () => wrapper.get('[data-testid="esc-composer-toolbar"]');

    it('stays one line with no toolbar while idle, and opens up on focus', async () => {
        mountComposer();
        expect(box().attributes('data-expanded')).toBe('false');
        expect(input().attributes('rows')).toBe('1');
        expect(toolbar().isVisible()).toBe(false);
        await box().trigger('focusin');
        expect(box().attributes('data-expanded')).toBe('true');
        expect(toolbar().isVisible()).toBe(true);
        expect(Number(input().attributes('rows'))).toBeGreaterThan(1);
    });

    it('closes again when focus leaves an empty composer, but stays open over a draft', async () => {
        mountComposer();
        await box().trigger('focusin');
        await box().trigger('focusout', { relatedTarget: document.body });
        expect(box().attributes('data-expanded')).toBe('false');
        await input().setValue('Half a reply');
        await box().trigger('focusout', { relatedTarget: document.body });
        expect(box().attributes('data-expanded')).toBe('true');
    });

    it('grows with the text up to 40% of the window, then scrolls', () => {
        mountComposer();
        expect(input().classes()).toEqual(expect.arrayContaining(['max-h-[40vh]', 'overflow-y-auto', 'resize-none']));
    });
});

describe('Composer recipients and notes', () => {
    it('says who a public reply goes to', () => {
        mountComposer({ recipient: { name: 'Sarah Chen', email: 'sarah@northwind.io' } });
        const to = wrapper.get('[data-testid="esc-composer-recipient"]');
        expect(to.text()).toBe('To Sarah Chen');
        expect(to.attributes('title')).toBe('Sarah Chen <sarah@northwind.io>');
    });

    it('says an internal note is for agents only instead, on an amber composer', async () => {
        mountComposer({ recipient: { name: 'Sarah Chen', email: 'sarah@northwind.io' }, mode: 'note' });
        expect(wrapper.find('[data-testid="esc-composer-recipient"]').exists()).toBe(false);
        expect(wrapper.get('[data-testid="esc-composer-note-cue"]').text()).toBe('Only agents can see internal notes');
        expect(wrapper.get('[data-testid="esc-composer"]').classes()).toContain('bg-[var(--esc-panel-note-bg)]');
    });
});

describe('Composer shortcuts', () => {
    it('sends and resolves with Ctrl Shift Enter', async () => {
        post.mockImplementation((url, data, options) => options?.onSuccess?.());
        mountComposer();
        await input().setValue('Fixed now.');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true });
        expect(post.mock.calls[0][0]).toBe('/reply');
        expect(post.mock.calls[1]).toEqual(['/status', { status: 'resolved' }, expect.any(Object)]);
    });

    it('only sends with Ctrl Shift Enter on a note', async () => {
        post.mockImplementation((url, data, options) => options?.onSuccess?.());
        mountComposer({ mode: 'note' });
        await input().setValue('Checked the logs.');
        await input().trigger('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true });
        expect(post).toHaveBeenCalledTimes(1);
        expect(post.mock.calls[0][0]).toBe('/note');
    });

    it('names the shortcuts on the send button and its menu', async () => {
        mountComposer();
        await input().setValue('Hi');
        expect(wrapper.get('[data-testid="esc-composer-send"]').attributes('title')).toMatch(/Enter/);
        await wrapper.get('[data-testid="esc-composer-send-menu"]').trigger('click');
        const resolve = wrapper.findAll('[role="menuitem"]').find((item) => item.text().startsWith('Send and resolve'));
        expect(resolve.get('kbd').text()).toMatch(/Shift Enter/);
    });
});

describe('Composer attachments and drafts', () => {
    const file = () => new window.File(['x'], 'trace.log', { type: 'text/plain' });

    it('keeps note attachments out of public replies and drops them when changing tickets', async () => {
        mountComposer({ mode: 'note' });
        await input().trigger('paste', { clipboardData: { files: [file()] } });
        await wrapper.setProps({ mode: 'reply' });
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);
        await input().setValue('An update');
        await wrapper.get('[data-testid="esc-composer-send"]').trigger('click');
        expect(post.mock.calls[0][1].attachments).toEqual([]);
        await wrapper.setProps({ mode: 'note' });
        expect(wrapper.get('[data-testid="esc-composer-files"]').text()).toContain('trace.log');
        await wrapper.setProps({ draftKey: 'ESC-2' });
        expect(wrapper.find('[data-testid="esc-composer-files"]').exists()).toBe(false);
    });

    it('attaches files dropped onto it', async () => {
        mountComposer();
        const box = wrapper.get('[data-testid="esc-composer"]');
        await box.trigger('dragover', { dataTransfer: { types: ['Files'], files: [] } });
        expect(box.attributes('data-dragging')).toBe('true');
        await box.trigger('drop', { dataTransfer: { types: ['Files'], files: [file()] } });
        expect(box.attributes('data-dragging')).toBeUndefined();
        expect(wrapper.get('[data-testid="esc-composer-files"]').text()).toContain('trace.log');
    });

    it('attaches files pasted into the text box', async () => {
        mountComposer();
        await input().trigger('paste', { clipboardData: { files: [file()] } });
        expect(wrapper.get('[data-testid="esc-composer-files"]').text()).toContain('trace.log');
    });

    it('discards a draft only after the agent confirms', async () => {
        vi.useFakeTimers();
        const confirm = vi.fn();
        window.confirm = confirm;
        mountComposer();
        await input().setValue('Not ready to send');
        vi.advanceTimersByTime(600);
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBe('Not ready to send');

        confirm.mockReturnValueOnce(false);
        await wrapper.get('[data-testid="esc-composer-discard"]').trigger('click');
        expect(input().element.value).toBe('Not ready to send');

        confirm.mockReturnValueOnce(true);
        await wrapper.get('[data-testid="esc-composer-discard"]').trigger('click');
        expect(input().element.value).toBe('');
        expect(window.localStorage.getItem('escalated-draft:ESC-1:reply')).toBeNull();
        expect(confirm).toHaveBeenCalledWith('Discard this draft? It cannot be recovered.');
        delete window.confirm;
    });

    it('offers no discard when there is nothing to lose', () => {
        mountComposer();
        expect(wrapper.find('[data-testid="esc-composer-discard"]').exists()).toBe(false);
    });
});

describe('Composer AI assist', () => {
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

    it('shows no AI buttons without the AI URLs', () => {
        mountComposer();
        expect(wrapper.find('[data-testid="esc-composer-ai-suggest"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="esc-composer-ai-rewrite"]').exists()).toBe(false);
    });

    it.each(['edit', 'mode', 'ticket'])('ignores a delayed suggestion after a change of %s', async (change) => {
        let finish;
        fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
        mountComposer({ aiSuggestUrl: '/suggest' });
        await wrapper.get('[data-testid="esc-composer-ai-suggest"]').trigger('click');
        if (change === 'edit') await input().setValue('My newer draft');
        if (change === 'mode') await wrapper.setProps({ mode: 'note' });
        if (change === 'ticket') await wrapper.setProps({ draftKey: 'ESC-2' });
        finish({ ok: true, status: 200, json: async () => ({ draft: 'Stale suggestion' }) });
        await flush();
        expect(input().element.value).toBe(change === 'edit' ? 'My newer draft' : '');
        expect(wrapper.find('[data-testid="esc-composer-ai-undo"]').exists()).toBe(false);
    });

    it('puts a suggested reply in the box without sending it, and undo restores the text', async () => {
        answer(200, { draft: 'Hi Sarah, the export is running again.' });
        mountComposer({ aiSuggestUrl: '/tickets/ESC-1/ai/suggest-reply' });
        await input().setValue('My own start');

        await wrapper.get('[data-testid="esc-composer-ai-suggest"]').trigger('click');
        await flush();
        await nextTick();

        expect(fetchMock).toHaveBeenCalledWith(
            '/tickets/ESC-1/ai/suggest-reply',
            expect.objectContaining({ method: 'POST', body: '{}' }),
        );
        expect(input().element.value).toBe('Hi Sarah, the export is running again.');
        expect(post).not.toHaveBeenCalled();

        await wrapper.get('[data-testid="esc-composer-ai-undo"]').trigger('click');
        expect(input().element.value).toBe('My own start');
        expect(wrapper.find('[data-testid="esc-composer-ai-undo"]').exists()).toBe(false);
    });

    it('hides Suggest reply on an internal note', async () => {
        mountComposer({ aiSuggestUrl: '/suggest', aiRewriteUrl: '/rewrite', mode: 'note' });
        expect(wrapper.find('[data-testid="esc-composer-ai-suggest"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="esc-composer-ai-rewrite"]').exists()).toBe(true);
    });

    it('rewrites the text with the chosen action', async () => {
        answer(200, { text: 'Could you send a screenshot, please?' });
        mountComposer({ aiRewriteUrl: '/ai/rewrite' });
        await input().setValue('send screenshot');

        await wrapper.get('[data-testid="esc-composer-ai-rewrite"]').trigger('click');
        const items = wrapper.findAll('[role="menuitem"]').map((item) => item.text());
        expect(items).toEqual([
            'Improve writing',
            'Make shorter',
            'More formal',
            'More friendly',
            'Fix spelling and grammar',
            'Translate to…',
        ]);
        await wrapper
            .findAll('[role="menuitem"]')
            .find((item) => item.text() === 'More formal')
            .trigger('click');
        await flush();
        await nextTick();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('/ai/rewrite');
        expect(JSON.parse(init.body)).toEqual({ text: 'send screenshot', action: 'formal' });
        expect(input().element.value).toBe('Could you send a screenshot, please?');

        await wrapper.get('[data-testid="esc-composer-ai-undo"]').trigger('click');
        expect(input().element.value).toBe('send screenshot');
    });

    it('asks for a language before translating', async () => {
        answer(200, { text: 'Hola' });
        mountComposer({ aiRewriteUrl: '/ai/rewrite' });
        await input().setValue('Hello');
        await wrapper.get('[data-testid="esc-composer-ai-rewrite"]').trigger('click');
        await wrapper
            .findAll('[role="menuitem"]')
            .find((item) => item.text() === 'Translate to…')
            .trigger('click');

        expect(fetchMock).not.toHaveBeenCalled();
        await wrapper.get('[data-testid="esc-composer-ai-language"]').setValue('Spanish');
        await wrapper.get('[data-testid="esc-composer-ai-translate"]').trigger('submit');
        await flush();
        await nextTick();

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            text: 'Hello',
            action: 'translate',
            language: 'Spanish',
        });
        expect(input().element.value).toBe('Hola');
    });

    it('does not call the provider to rewrite an empty box', async () => {
        mountComposer({ aiRewriteUrl: '/ai/rewrite' });
        await wrapper.get('[data-testid="esc-composer-ai-rewrite"]').trigger('click');
        await wrapper.findAll('[role="menuitem"]')[0].trigger('click');
        expect(fetchMock).not.toHaveBeenCalled();
        expect(wrapper.get('[data-testid="esc-composer-ai-error"]').text()).toContain('Write something first');
    });

    it('shows the provider error and keeps the text', async () => {
        answer(422, { message: 'The provider answered 401: Incorrect API key provided.' });
        mountComposer({ aiSuggestUrl: '/suggest' });
        await input().setValue('Keep me');
        await wrapper.get('[data-testid="esc-composer-ai-suggest"]').trigger('click');
        await flush();
        await nextTick();

        expect(wrapper.get('[data-testid="esc-composer-ai-error"]').text()).toBe(
            'The provider answered 401: Incorrect API key provided.',
        );
        expect(input().element.value).toBe('Keep me');
        expect(wrapper.find('[data-testid="esc-composer-ai-undo"]').exists()).toBe(false);
    });

    it('says when the agent is over the rate limit', async () => {
        answer(429, { message: 'Too Many Attempts.' });
        mountComposer({ aiSuggestUrl: '/suggest' });
        await wrapper.get('[data-testid="esc-composer-ai-suggest"]').trigger('click');
        await flush();
        await nextTick();
        expect(wrapper.get('[data-testid="esc-composer-ai-error"]').text()).toBe(
            'Too many AI requests. Try again in a minute.',
        );
    });
});
