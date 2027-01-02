<script setup>
import { computed, ref } from 'vue';
import EscalatedLayout from '../../components/EscalatedLayout.vue';
import { useI18n } from '../../composables/useI18n';
import { usePanelDark } from '../../composables/usePanelDark';
import { requestHeaders } from '../../utils/http';
import { relativeTime, shortDate } from '../../utils/relativeTime';

const props = defineProps({
    /** The MCP endpoint URL clients connect to. */
    mcp_url: { type: String, required: true },
    /** The agent's own MCP tokens: `{id, name, created_at, last_used_at, expires_at}`. */
    tokens: { type: Array, default: () => [] },
    /** POST `{name}` answers `{token, plain_text_token, mcp_url}`, the only time the token is sent. */
    create_url: { type: String, required: true },
    /** DELETE; contains `__ID__`, replaced with the token's id. */
    revoke_url_template: { type: String, required: true },
    /** What the admin lets assistants do: `{allow_customer_replies, allow_ticket_updates}`. */
    settings: { type: Object, default: () => ({}) },
});

const { t, locale } = useI18n();
const dark = usePanelDark();

const TOKEN_PLACEHOLDER = 'YOUR_TOKEN';

const connections = ref([...props.tokens]);
const name = ref('');
const creating = ref(false);
const createError = ref('');
/** `{name, token, url}` of the connection just created; the token is never shown again. */
const created = ref(null);
const confirmingId = ref(null);
const revokeError = ref('');
const copiedKey = ref(null);
const copyFailed = ref(false);
const activeTab = ref('claude_code');

const allowReplies = computed(() => props.settings?.allow_customer_replies === true);
const allowUpdates = computed(() => props.settings?.allow_ticket_updates !== false);

const serverUrl = computed(() => created.value?.url || props.mcp_url);
const token = computed(() => created.value?.token || TOKEN_PLACEHOLDER);

const claudeCodeCommand = computed(
    () =>
        `claude mcp add --transport http escalated ${serverUrl.value} --header "Authorization: Bearer ${token.value}"`,
);
const claudeCodePrompt = computed(() => t('mcp.claude_code_prompt', { command: claudeCodeCommand.value }));
const claudeDesktopConfig = computed(() =>
    JSON.stringify(
        {
            mcpServers: {
                escalated: {
                    command: 'npx',
                    args: ['-y', 'mcp-remote', serverUrl.value, '--header', `Authorization:Bearer ${token.value}`],
                },
            },
        },
        null,
        2,
    ),
);
const cursorConfig = computed(() =>
    JSON.stringify(
        {
            mcpServers: {
                escalated: { url: serverUrl.value, headers: { Authorization: `Bearer ${token.value}` } },
            },
        },
        null,
        2,
    ),
);
const vscodeConfig = computed(() =>
    JSON.stringify(
        {
            servers: {
                escalated: { type: 'http', url: serverUrl.value, headers: { Authorization: `Bearer ${token.value}` } },
            },
        },
        null,
        2,
    ),
);

const tabs = computed(() => [
    { key: 'claude_code', label: t('mcp.tab_claude_code') },
    { key: 'claude_desktop', label: t('mcp.tab_claude_desktop') },
    { key: 'other', label: t('mcp.tab_other') },
    { key: 'web', label: t('mcp.tab_web') },
]);

async function create() {
    const value = name.value.trim();
    if (!value || creating.value) return;
    creating.value = true;
    createError.value = '';
    try {
        const response = await fetch(props.create_url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: requestHeaders({ json: true, url: props.create_url }),
            body: JSON.stringify({ name: value }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.plain_text_token) {
            createError.value = data.errors?.name?.[0] || data.message || t('mcp.create_failed');
            return;
        }
        created.value = {
            name: data.token?.name || value,
            token: data.plain_text_token,
            url: data.mcp_url || props.mcp_url,
        };
        if (data.token) connections.value = [data.token, ...connections.value];
        name.value = '';
        activeTab.value = 'claude_code';
    } catch {
        createError.value = t('mcp.create_failed');
    } finally {
        creating.value = false;
    }
}

async function revoke(id) {
    revokeError.value = '';
    const url = props.revoke_url_template.replace('__ID__', encodeURIComponent(id));
    try {
        const response = await fetch(url, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: requestHeaders({ url }),
        });
        if (!response.ok && response.status !== 404) {
            revokeError.value = t('mcp.revoke_failed');
            return;
        }
        connections.value = connections.value.filter((connection) => connection.id !== id);
    } catch {
        revokeError.value = t('mcp.revoke_failed');
    } finally {
        if (confirmingId.value === id) confirmingId.value = null;
    }
}

async function copy(key, text) {
    copyFailed.value = false;
    try {
        if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
        await navigator.clipboard.writeText(text);
        copiedKey.value = key;
        setTimeout(() => {
            if (copiedKey.value === key) copiedKey.value = null;
        }, 2000);
    } catch {
        copyFailed.value = true;
    }
}

function onTabKeydown(event, index) {
    const keys = { ArrowRight: 1, ArrowLeft: -1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = (index + keys[event.key] + tabs.value.length) % tabs.value.length;
    activeTab.value = tabs.value[next].key;
    event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus();
}

const headingText = computed(() => (dark.value ? 'text-[var(--esc-panel-text)]' : 'text-gray-900'));
const mutedText = computed(() => (dark.value ? 'text-[var(--esc-panel-text-muted)]' : 'text-gray-500'));
const bodyText = computed(() => (dark.value ? 'text-[var(--esc-panel-text-secondary)]' : 'text-gray-700'));
const card = computed(() =>
    dark.value ? 'border-[var(--esc-panel-border)] bg-[var(--esc-panel-surface-alt)]' : 'border-gray-200 bg-white',
);
const codeBlock = computed(() =>
    dark.value
        ? 'border-[var(--esc-panel-border)] bg-[var(--esc-panel-bg)] text-[var(--esc-panel-text)]'
        : 'border-gray-200 bg-gray-50 text-gray-900',
);
const buttonBase =
    'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--esc-panel-accent)] disabled:opacity-60';
const primaryButton = computed(() =>
    dark.value ? 'bg-white text-black hover:bg-neutral-200' : 'bg-gray-900 text-white hover:bg-gray-800',
);
const secondaryButton = computed(() =>
    dark.value
        ? 'bg-[var(--esc-panel-hover)] text-[var(--esc-panel-text)] hover:bg-[var(--esc-panel-active)]'
        : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
);
</script>

<template>
    <EscalatedLayout :title="t('mcp.title')">
        <div class="mx-auto max-w-3xl space-y-6">
            <div>
                <h2 :class="headingText" class="text-lg font-semibold">{{ t('mcp.title') }}</h2>
                <p :class="mutedText" class="mt-1 text-sm">{{ t('mcp.intro') }}</p>
            </div>

            <!-- What an assistant may do here -->
            <section :class="card" class="rounded-lg border p-5" data-testid="mcp-abilities">
                <h3 :class="headingText" class="text-sm font-semibold">{{ t('mcp.can_heading') }}</h3>
                <ul :class="bodyText" class="mt-2 list-disc space-y-1 pl-5 text-sm">
                    <li>{{ t('mcp.can_read') }}</li>
                    <li>{{ t('mcp.can_note') }}</li>
                    <li>{{ allowUpdates ? t('mcp.can_update') : t('mcp.cannot_update') }}</li>
                    <li>{{ allowReplies ? t('mcp.can_reply') : t('mcp.cannot_reply') }}</li>
                </ul>
                <p
                    :class="
                        dark
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                    "
                    class="mt-4 rounded-lg border p-3 text-sm"
                >
                    {{ t('mcp.untrusted_notice') }}
                </p>
            </section>

            <!-- New connection -->
            <section :class="card" class="rounded-lg border p-5">
                <h3 :class="headingText" class="text-sm font-semibold">{{ t('mcp.create_heading') }}</h3>
                <form class="mt-3 flex flex-wrap items-end gap-3" @submit.prevent="create">
                    <label class="min-w-0 flex-1">
                        <span :class="bodyText" class="mb-1 block text-xs font-medium">{{ t('mcp.name_label') }}</span>
                        <input
                            v-model="name"
                            type="text"
                            maxlength="64"
                            data-testid="mcp-name"
                            :placeholder="t('mcp.name_placeholder')"
                            :class="
                                dark
                                    ? 'border-[var(--esc-panel-border-input)] bg-[var(--esc-panel-hover)] text-[var(--esc-panel-text)] placeholder-[var(--esc-panel-text-muted)]'
                                    : 'border-gray-300 bg-white text-gray-900 placeholder-gray-400'
                            "
                            class="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--esc-panel-accent)]"
                        />
                    </label>
                    <button
                        type="submit"
                        data-testid="mcp-create"
                        :disabled="creating || !name.trim()"
                        :class="[buttonBase, primaryButton, 'py-2']"
                    >
                        {{ creating ? t('mcp.creating') : t('mcp.create') }}
                    </button>
                </form>
                <p v-if="createError" role="alert" class="mt-2 text-sm text-rose-500">{{ createError }}</p>

                <div
                    v-if="created"
                    data-testid="mcp-created"
                    :class="dark ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-emerald-300 bg-emerald-50'"
                    class="mt-4 space-y-3 rounded-lg border p-4"
                >
                    <p :class="dark ? 'text-emerald-300' : 'text-emerald-800'" class="text-sm font-medium">
                        {{ t('mcp.token_once') }}
                    </p>
                    <div v-for="field in ['token', 'url']" :key="field">
                        <span :class="bodyText" class="block text-xs font-medium">
                            {{ field === 'token' ? t('mcp.token_label') : t('mcp.url_label') }}
                        </span>
                        <div class="mt-1 flex items-center gap-2">
                            <code
                                :data-testid="`mcp-created-${field}`"
                                :class="codeBlock"
                                class="min-w-0 flex-1 break-all rounded-md border px-2 py-1.5 font-mono text-xs"
                                >{{ field === 'token' ? created.token : created.url }}</code
                            >
                            <button
                                type="button"
                                :class="[buttonBase, secondaryButton]"
                                @click="copy(field, field === 'token' ? created.token : created.url)"
                            >
                                {{ copiedKey === field ? t('mcp.copied') : t('mcp.copy') }}
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            <!-- Client instructions -->
            <section :class="card" class="rounded-lg border p-5">
                <h3 :class="headingText" class="text-sm font-semibold">{{ t('mcp.setup_heading') }}</h3>
                <p v-if="!created" :class="mutedText" class="mt-1 text-sm" data-testid="mcp-placeholder-note">
                    {{ t('mcp.setup_placeholder_note') }}
                </p>

                <div
                    role="tablist"
                    :aria-label="t('mcp.setup_heading')"
                    :class="dark ? 'border-[var(--esc-panel-border)]' : 'border-gray-200'"
                    class="mt-4 flex flex-wrap gap-1 border-b"
                >
                    <button
                        v-for="(tab, index) in tabs"
                        :id="`mcp-tab-${tab.key}`"
                        :key="tab.key"
                        type="button"
                        role="tab"
                        :data-testid="`mcp-tab-${tab.key}`"
                        :aria-selected="activeTab === tab.key ? 'true' : 'false'"
                        :aria-controls="`mcp-panel-${tab.key}`"
                        :tabindex="activeTab === tab.key ? 0 : -1"
                        :class="
                            activeTab === tab.key
                                ? dark
                                    ? 'border-[var(--esc-panel-accent)] text-[var(--esc-panel-text)]'
                                    : 'border-gray-900 text-gray-900'
                                : [mutedText, 'border-transparent']
                        "
                        class="-mb-px border-b-2 px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--esc-panel-accent)]"
                        @click="activeTab = tab.key"
                        @keydown="onTabKeydown($event, index)"
                    >
                        {{ tab.label }}
                    </button>
                </div>

                <div
                    :id="`mcp-panel-${activeTab}`"
                    role="tabpanel"
                    :aria-labelledby="`mcp-tab-${activeTab}`"
                    :data-testid="`mcp-panel-${activeTab}`"
                    class="mt-4 space-y-4"
                >
                    <template v-if="activeTab === 'claude_code'">
                        <p :class="bodyText" class="text-sm">{{ t('mcp.claude_code_help') }}</p>
                        <div class="space-y-2">
                            <pre
                                data-testid="mcp-claude-code-prompt"
                                :class="codeBlock"
                                class="whitespace-pre-wrap break-words rounded-md border p-3 font-mono text-xs"
                                >{{ claudeCodePrompt }}</pre>
                            <button
                                type="button"
                                :class="[buttonBase, secondaryButton]"
                                @click="copy('claude_code', claudeCodePrompt)"
                            >
                                {{ copiedKey === 'claude_code' ? t('mcp.copied') : t('mcp.copy') }}
                            </button>
                        </div>
                    </template>

                    <template v-else-if="activeTab === 'claude_desktop'">
                        <p :class="bodyText" class="text-sm">{{ t('mcp.claude_desktop_help') }}</p>
                        <div class="space-y-2">
                            <pre
                                data-testid="mcp-claude-desktop-config"
                                :class="codeBlock"
                                class="overflow-x-auto rounded-md border p-3 font-mono text-xs"
                                >{{ claudeDesktopConfig }}</pre>
                            <button
                                type="button"
                                :class="[buttonBase, secondaryButton]"
                                @click="copy('claude_desktop', claudeDesktopConfig)"
                            >
                                {{ copiedKey === 'claude_desktop' ? t('mcp.copied') : t('mcp.copy') }}
                            </button>
                        </div>
                    </template>

                    <template v-else-if="activeTab === 'other'">
                        <div
                            v-for="snippet in [
                                { key: 'cursor', help: t('mcp.other_help_cursor'), text: cursorConfig },
                                { key: 'vscode', help: t('mcp.other_help_vscode'), text: vscodeConfig },
                            ]"
                            :key="snippet.key"
                            class="space-y-2"
                        >
                            <p :class="bodyText" class="text-sm">{{ snippet.help }}</p>
                            <pre
                                :data-testid="`mcp-${snippet.key}-config`"
                                :class="codeBlock"
                                class="overflow-x-auto rounded-md border p-3 font-mono text-xs"
                                >{{ snippet.text }}</pre>
                            <button
                                type="button"
                                :class="[buttonBase, secondaryButton]"
                                @click="copy(snippet.key, snippet.text)"
                            >
                                {{ copiedKey === snippet.key ? t('mcp.copied') : t('mcp.copy') }}
                            </button>
                        </div>
                        <p :class="mutedText" class="text-sm">{{ t('mcp.other_help_generic') }}</p>
                    </template>

                    <template v-else>
                        <p :class="bodyText" class="text-sm" data-testid="mcp-web-help">{{ t('mcp.web_help') }}</p>
                    </template>
                </div>
                <p v-if="copyFailed" role="alert" class="mt-2 text-sm text-rose-500">{{ t('mcp.copy_failed') }}</p>
            </section>

            <!-- Existing connections -->
            <section class="space-y-3">
                <h3 :class="headingText" class="text-sm font-semibold">{{ t('mcp.connections_heading') }}</h3>
                <p v-if="revokeError" role="alert" class="text-sm text-rose-500">{{ revokeError }}</p>
                <p
                    v-if="!connections.length"
                    :class="[card, mutedText]"
                    class="rounded-lg border p-6 text-center text-sm"
                >
                    {{ t('mcp.empty') }}
                </p>
                <ul v-else class="space-y-3">
                    <li
                        v-for="connection in connections"
                        :key="connection.id"
                        data-testid="mcp-connection"
                        :class="card"
                        class="flex flex-wrap items-start justify-between gap-4 rounded-lg border p-4"
                    >
                        <div class="min-w-0 space-y-1">
                            <p :class="headingText" class="break-words text-sm font-semibold">{{ connection.name }}</p>
                            <p :class="mutedText" class="text-xs">
                                {{ t('mcp.created', { date: shortDate(connection.created_at, locale) }) }}
                                <span aria-hidden="true" class="mx-1">&middot;</span>
                                {{
                                    connection.last_used_at
                                        ? t('mcp.last_used', { time: relativeTime(connection.last_used_at, locale) })
                                        : t('mcp.never_used')
                                }}
                            </p>
                        </div>
                        <div class="flex shrink-0 items-center gap-2">
                            <template v-if="confirmingId === connection.id">
                                <span :class="headingText" class="text-sm">{{ t('mcp.revoke_confirm') }}</span>
                                <button
                                    type="button"
                                    :class="[
                                        buttonBase,
                                        dark
                                            ? 'bg-rose-500 text-white hover:bg-rose-400'
                                            : 'bg-rose-600 text-white hover:bg-rose-700',
                                    ]"
                                    @click="revoke(connection.id)"
                                >
                                    {{ t('mcp.revoke_yes') }}
                                </button>
                                <button
                                    type="button"
                                    :class="[buttonBase, secondaryButton]"
                                    @click="confirmingId = null"
                                >
                                    {{ t('mcp.cancel') }}
                                </button>
                            </template>
                            <button
                                v-else
                                type="button"
                                :class="[buttonBase, secondaryButton]"
                                @click="confirmingId = connection.id"
                            >
                                {{ t('mcp.revoke') }}
                            </button>
                        </div>
                    </li>
                </ul>
            </section>
        </div>
    </EscalatedLayout>
</template>
