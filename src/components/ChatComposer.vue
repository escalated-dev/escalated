<script setup>
import { ref, computed, inject, onBeforeUnmount, watch } from 'vue';
import { useI18n } from '../composables/useI18n';
import MentionDropdown from './MentionDropdown.vue';
import { useMentions } from '../composables/useMentions';
import { toast } from '../composables/useAgentToasts';
import { requestHeaders } from '../utils/http';

const props = defineProps({
    sessionId: { type: [String, Number], default: null },
    /** Whose unsent text this is. Defaults to the session, or to the send URL without one. */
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

const body = ref('');
const isNote = ref(false);
const files = ref([]);
const submitting = ref(false);
const sendFailed = ref(false);
// Refused messages waiting for the box to be free again.
const unsent = ref([]);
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

let sessionVersion = 0;
const chatKey = computed(() => props.draftKey || (props.sessionId ?? props.sendEndpoint));
// What was left unsent in each chat, until this composer is unmounted.
const drafts = new Map();

watch(chatKey, (key, previous) => {
    if (previous !== '') {
        drafts.set(previous, {
            body: body.value,
            files: files.value,
            isNote: isNote.value,
            sendFailed: sendFailed.value,
            unsent: unsent.value,
        });
    }
    sessionVersion++;
    window.clearTimeout(typingTimer);
    lastTypingSent = 0;
    submitting.value = false;
    closeMentions();
    const draft = drafts.get(key);
    drafts.delete(key);
    body.value = draft?.body ?? '';
    files.value = draft?.files ?? [];
    isNote.value = draft?.isNote ?? false;
    sendFailed.value = draft?.sendFailed ?? false;
    unsent.value = draft?.unsent ?? [];
    restoreUnsent();
});

onBeforeUnmount(() => {
    sessionVersion++;
    drafts.clear();
    window.clearTimeout(typingTimer);
});

function onInput() {
    restoreUnsent();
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
    restoreUnsent();
}

function uploadBody(payload) {
    if (!payload.attachments.length) return JSON.stringify(payload);
    const form = new window.FormData();
    form.append('body', payload.body);
    form.append('is_internal_note', payload.is_internal_note ? '1' : '0');
    for (const file of payload.attachments) form.append('attachments[]', file);
    return form;
}

// Text still in an input method is not in `body` yet.
let composing = false;

function onCompositionEnd() {
    composing = false;
    restoreUnsent();
}

/** Put the oldest refused message back in the box, unless the agent is writing there. */
function restoreUnsent() {
    if (!unsent.value.length || composing || body.value.trim() || files.value.length) return;
    const [payload, ...rest] = unsent.value;
    // A note about to be written must not turn into a public reply.
    if (isNote.value && !payload.is_internal_note) return;
    unsent.value = rest;
    body.value = payload.body;
    files.value = payload.attachments;
    isNote.value = payload.is_internal_note;
    sendFailed.value = true;
}

async function submit() {
    if (!body.value.trim() || submitting.value || props.disabled) return;
    const version = sessionVersion;
    const key = chatKey.value;
    sendFailed.value = false;
    // A host that sends the messages itself takes the next one at any time.
    submitting.value = !!props.sendEndpoint;
    window.clearTimeout(typingTimer);
    lastTypingSent = 0;

    const payload = {
        body: body.value,
        is_internal_note: isNote.value,
        attachments: [...files.value],
    };

    // Vue events discard return values. A host that sends the message itself
    // can register its delivery promise synchronously, so a refusal is noticed.
    let delivery;
    if (props.sendEndpoint) emit('send', payload);
    else emit('send', payload, (promise) => (delivery = promise));

    // Cleared at once: what is typed while this is sending is the next message.
    closeMentions();
    body.value = '';
    files.value = [];
    isNote.value = false;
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
        if (version !== sessionVersion) toast(t('chat.send_failed'), 'error');
        const draft = drafts.get(key);
        // Kept with its own chat, which may no longer be the one on screen.
        if (draft) draft.unsent = [...draft.unsent, payload];
        else if (key === chatKey.value) unsent.value = [...unsent.value, payload];
        if (version !== sessionVersion && key === chatKey.value) restoreUnsent();
    }

    if (version !== sessionVersion) return;
    submitting.value = false;
    restoreUnsent();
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
                @click="
                    isNote = false;
                    restoreUnsent();
                "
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

        <div v-if="sendFailed || unsent.length" role="alert" class="px-3 pt-2 text-sm text-rose-600">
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
                    @compositionend="onCompositionEnd"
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
