<script>
/** What was left unsent, by draft key, for as long as the page is open. */
export const keptDrafts = new Map();

/** What tells one chat from the next: the draft key, else the session, else the send URL. */
export const chatKey = ({ draftKey, sessionId, sendEndpoint }) => String(draftKey || (sessionId ?? sendEndpoint));
</script>

<script setup>
import { ref, computed, inject, onBeforeUnmount, reactive, toRefs, watchEffect } from 'vue';
import { useI18n } from '../composables/useI18n';
import MentionDropdown from './MentionDropdown.vue';
import { useMentions } from '../composables/useMentions';
import { toast } from '../composables/useAgentToasts';
import { requestHeaders } from '../utils/http';

/** The box of one chat; ChatComposer.vue makes a new one for each `chatKey`. */
const props = defineProps({
    sessionId: { type: [String, Number], default: null },
    /** Keys the unsent text; must differ per account, agent and chat. Without it nothing is kept. */
    draftKey: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
    allowNotes: { type: Boolean, default: false },
    allowAttachments: { type: Boolean, default: true },
    sendEndpoint: { type: String, default: '' },
    typingEndpoint: { type: String, default: '' },
});

const emit = defineEmits(['send', 'typing']);

const escDark = inject(
    'esc-dark',
    computed(() => false),
);
const { t } = useI18n();

// `unsent`: messages waiting for the box to be free. `failed`: the box holds one.
const draft =
    keptDrafts.get(props.draftKey) ??
    reactive({ body: '', files: [], isNote: false, failed: false, unsent: [], sending: 0 });
const { body, files, isNote, failed, unsent } = toRefs(draft);

/** Keep the draft after this box is gone, if anything in it is unfinished. */
function keep() {
    if (!props.draftKey) return;
    if (draft.sending || body.value.trim() || files.value.length || unsent.value.length) {
        keptDrafts.set(props.draftKey, draft);
    } else keptDrafts.delete(props.draftKey);
}

const inBox = () => ({ body: body.value, is_internal_note: isNote.value, attachments: [...files.value] });
const allowed = ({ is_internal_note: note, attachments }) =>
    (!note || props.allowNotes) && (!attachments.length || props.allowAttachments);

function fill({ body: text, is_internal_note: note, attachments }) {
    body.value = text;
    isNote.value = note;
    files.value = attachments;
}
const clear = () => fill({ body: '', is_internal_note: false, attachments: [] });

const submitting = ref(false);
// Text still in an input method is not in `body` yet.
const composing = ref(false);
const textareaRef = ref(null);
const mentionDropdownRef = ref(null);

const {
    suggestions,
    isActive: mentionActive,
    loading: mentionLoading,
    pending: mentionPending,
    onTextChange,
    insertMention,
    close: closeMentions,
} = useMentions();

function onMentionInput() {
    if (textareaRef.value) {
        onTextChange(textareaRef.value, body.value);
    }
}

function handleMentionSelect(agent) {
    body.value = insertMention(body.value, agent);
    textareaRef.value?.focus();
}

// Typing indicator: debounced POST every 3 seconds while typing
let lastTypingSent = 0;
let typingTimer = null;

let mounted = true;
onBeforeUnmount(() => {
    mounted = false;
    if (composing.value) body.value = textareaRef.value.value;
    keep();
    window.clearTimeout(typingTimer);
});

// Put the oldest waiting message back once the box is free. One with a note or
// files this box does not allow waits, and no reply is put into a started note.
watchEffect(() => {
    if (composing.value) return;
    const current = inBox();
    const empty = !current.body.trim() && !current.attachments.length;
    if (!allowed(current)) {
        if (!empty) unsent.value = [...unsent.value, current];
        clear();
    } else if (!empty) return;
    failed.value = false;
    const next = unsent.value.find((m) => allowed(m) && (m.is_internal_note || !isNote.value));
    if (!next) return;
    unsent.value = unsent.value.filter((m) => m !== next);
    fill(next);
    failed.value = true;
});

function onInput() {
    if (isNote.value || props.disabled) return;
    emit('typing');
    if (!props.typingEndpoint) return;
    const now = Date.now();
    if (now - lastTypingSent < 3000) return;
    lastTypingSent = now;
    sendTypingIndicator();

    window.clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => {
        lastTypingSent = 0;
    }, 4000);
}

async function sendTypingIndicator() {
    try {
        await fetch(props.typingEndpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: requestHeaders({ json: true }),
        });
    } catch {
        // silently ignore
    }
}

function handleKeydown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    // Let mention dropdown handle keys first
    if (mentionActive.value && mentionDropdownRef.value) {
        const handled = mentionDropdownRef.value.onKeydown(e);
        if (handled) return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submit();
    }
}

function triggerFileInput() {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.addEventListener('change', () => {
        if (input.files) {
            files.value = [...files.value, ...Array.from(input.files)];
        }
    });
    input.click();
}

function removeFile(index) {
    files.value.splice(index, 1);
}

function uploadBody(payload) {
    if (!payload.attachments.length) return JSON.stringify(payload);
    const form = new window.FormData();
    form.append('body', payload.body);
    form.append('is_internal_note', payload.is_internal_note ? '1' : '0');
    for (const file of payload.attachments) form.append('attachments[]', file);
    return form;
}

async function submit() {
    const payload = inBox();
    if (!payload.body.trim() || submitting.value || props.disabled || !allowed(payload)) return;
    // A host that sends the messages itself takes the next one at any time.
    submitting.value = !!props.sendEndpoint;
    draft.sending++;
    window.clearTimeout(typingTimer);
    lastTypingSent = 0;

    // Vue events discard return values. A host that sends the message itself
    // can register its delivery promise synchronously, so a refusal is noticed.
    let delivery;
    if (props.sendEndpoint) emit('send', payload);
    else
        emit('send', payload, (promise) => {
            delivery = promise;
        });

    // Cleared at once: what is typed while this is sending is the next message.
    closeMentions();
    clear();
    failed.value = false;
    textareaRef.value?.focus();

    try {
        if (props.sendEndpoint) {
            const response = await fetch(props.sendEndpoint, {
                method: 'POST',
                credentials: 'same-origin',
                headers: requestHeaders({ json: !payload.attachments.length, url: props.sendEndpoint }),
                body: uploadBody(payload),
            });
            if (!response.ok) throw new Error('Send failed');
        } else if (delivery) {
            await delivery;
        }
    } catch {
        if (!mounted) toast(t('chat.send_failed'), 'error');
        unsent.value = [...unsent.value, payload];
    }
    submitting.value = false;
    draft.sending--;
    if (!mounted) keep();
}
</script>

<template>
    <div
        :class="[
            'border-t',
            isNote
                ? escDark
                    ? 'border-amber-500/20 bg-amber-500/5'
                    : 'border-yellow-200 bg-yellow-50'
                : escDark
                  ? 'border-white/[0.06] bg-neutral-900/60'
                  : 'border-gray-200 bg-white',
        ]"
    >
        <!-- Note/Reply toggle -->
        <div v-if="allowNotes" class="flex gap-1 px-3 pt-2">
            <button
                type="button"
                :class="[
                    'rounded px-2 py-0.5 text-xs font-medium transition-colors',
                    !isNote
                        ? escDark
                            ? 'bg-cyan-500/15 text-white'
                            : 'bg-blue-100 text-blue-700'
                        : escDark
                          ? 'text-neutral-500 hover:text-neutral-300'
                          : 'text-gray-400 hover:text-gray-600',
                ]"
                @click="isNote = false"
            >
                {{ t('reply.reply') }}
            </button>
            <button
                type="button"
                :class="[
                    'rounded px-2 py-0.5 text-xs font-medium transition-colors',
                    isNote
                        ? escDark
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-yellow-100 text-yellow-700'
                        : escDark
                          ? 'text-neutral-500 hover:text-neutral-300'
                          : 'text-gray-400 hover:text-gray-600',
                ]"
                aria-label="Internal note"
                @click="isNote = true"
            >
                {{ t('chat.note') }}
            </button>
        </div>

        <!-- File list -->
        <div v-if="files.length" class="flex flex-wrap gap-2 px-3 pt-2">
            <span
                v-for="(file, i) in files"
                :key="i"
                :class="[
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs',
                    escDark ? 'bg-neutral-800 text-neutral-400' : 'bg-gray-100 text-gray-600',
                ]"
            >
                {{ file.name }}
                <button
                    type="button"
                    aria-label="Remove attachment"
                    :class="[escDark ? 'text-rose-400 hover:text-rose-300' : 'text-red-500 hover:text-red-700']"
                    @click="removeFile(i)"
                >
                    &times;
                </button>
            </span>
        </div>

        <div v-if="failed || unsent.length" role="alert" class="px-3 pt-2 text-sm text-rose-600">
            <p>{{ t('chat.send_failed') }}</p>
            <div v-if="unsent.length" class="max-h-24 overflow-y-auto" tabindex="0" data-testid="esc-chat-unsent">
                <p v-for="(message, i) in unsent" :key="i" class="whitespace-pre-wrap break-words">
                    {{ message.body }}
                </p>
            </div>
        </div>

        <!-- Input row -->
        <div class="flex items-end gap-2 p-3">
            <!-- Attachment button -->
            <button
                v-if="allowAttachments"
                type="button"
                :disabled="disabled"
                :class="[
                    'flex-shrink-0 rounded-lg p-2 transition-colors',
                    disabled
                        ? 'cursor-not-allowed opacity-40'
                        : escDark
                          ? 'text-neutral-500 hover:bg-white/[0.04] hover:text-neutral-300'
                          : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600',
                ]"
                aria-label="Attach file"
                @click="triggerFileInput"
            >
                <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
                    <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13"
                    />
                </svg>
            </button>

            <!-- Text input -->
            <div class="relative flex-1">
                <textarea
                    ref="textareaRef"
                    v-model="body"
                    :disabled="disabled"
                    rows="1"
                    :placeholder="isNote ? t('reply.write_internal_note') : t('chat.placeholder')"
                    :class="[
                        'w-full resize-none rounded-xl border px-4 py-2 text-sm focus:outline-none focus:ring-1',
                        disabled && 'cursor-not-allowed opacity-50',
                        escDark
                            ? 'border-white/10 bg-neutral-950 text-neutral-200 placeholder-neutral-600 focus:border-white/20 focus:ring-white/10'
                            : 'border-gray-300 bg-white text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:ring-blue-500',
                    ]"
                    aria-label="Chat message"
                    @input="
                        onInput();
                        onMentionInput();
                    "
                    @keydown="handleKeydown"
                    @compositionstart="composing = true"
                    @compositionend="composing = false"
                    @change="composing = false"
                ></textarea>
                <MentionDropdown
                    ref="mentionDropdownRef"
                    :suggestions="suggestions"
                    :visible="mentionActive"
                    :loading="mentionLoading"
                    :pending="mentionPending"
                    class="bottom-0 left-0 translate-y-full"
                    @select="handleMentionSelect"
                    @close="closeMentions"
                />
            </div>

            <!-- Send button -->
            <button
                type="button"
                :disabled="!body.trim() || submitting || disabled"
                :class="[
                    'flex-shrink-0 rounded-xl p-2 transition-all',
                    !body.trim() || submitting || disabled ? 'cursor-not-allowed opacity-40' : '',
                    isNote
                        ? 'bg-amber-500 text-white hover:bg-amber-400'
                        : escDark
                          ? 'bg-gradient-to-r from-cyan-500 to-violet-500 text-white hover:from-cyan-400 hover:to-violet-400'
                          : 'bg-blue-600 text-white hover:bg-blue-500',
                ]"
                aria-label="Send message"
                @click="submit"
            >
                <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                    />
                </svg>
            </button>
        </div>
    </div>
</template>
