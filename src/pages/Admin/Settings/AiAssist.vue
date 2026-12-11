<script setup>
import EscalatedLayout from '../../../components/EscalatedLayout.vue';
import { router, useForm, usePage } from '@inertiajs/vue3';
import { computed, reactive, ref } from 'vue';
import { useI18n } from '../../../composables/useI18n';
import { AI_PRESETS, postAi, presetFor } from '../../../utils/aiAssist';

/**
 * Admin > Settings > AI assist: provider connections, the feature switches,
 * the admin's instructions, what is sent, limits, and the usage log.
 *
 * API keys only travel one way. The backend answers `api_key_set`, never the
 * key; a blank key field on edit keeps the saved key. Changing a saved
 * connection's server needs the key typed again (the backend enforces that).
 */
const props = defineProps({
    /** Every `ai_*` setting, already typed (booleans, numbers, strings). */
    settings: { type: Object, default: () => ({}) },
    /** `[{ id, name, driver, base_url, model, is_active, api_key_set }]` */
    connections: { type: Array, default: () => [] },
    /** The drivers this backend supports, e.g. `['openai_compatible', 'anthropic']`. */
    drivers: { type: Array, default: () => ['openai_compatible', 'anthropic'] },
    /** The last 100 requests, newest first, without their text. */
    usage: { type: Array, default: () => [] },
});

const { t } = useI18n();
const page = usePage();
const prefix = computed(() => {
    const p = page.props.escalated?.prefix || 'support';
    return p.startsWith('/') ? p : `/${p}`;
});

// Named routes when the host has them, else the documented paths.
function url(name, path, params) {
    try {
        const resolved = route(name, params);
        if (typeof resolved === 'string' && resolved && resolved !== '#') return resolved;
    } catch {
        // not registered: fall through
    }
    return `${prefix.value}/admin/settings/ai${path}`;
}

// --- Settings ------------------------------------------------------------------
const settingsForm = useForm({
    ai_enabled: !!props.settings.ai_enabled,
    ai_default_connection_id: props.settings.ai_default_connection_id ?? null,
    ai_feature_suggest_reply: props.settings.ai_feature_suggest_reply ?? true,
    ai_feature_summarize: props.settings.ai_feature_summarize ?? true,
    ai_feature_rewrite: props.settings.ai_feature_rewrite ?? true,
    ai_instructions: props.settings.ai_instructions ?? '',
    ai_include_internal_notes: !!props.settings.ai_include_internal_notes,
    ai_include_customer_email: !!props.settings.ai_include_customer_email,
    ai_knowledge_base: props.settings.ai_knowledge_base ?? true,
    ai_max_output_tokens: props.settings.ai_max_output_tokens ?? 800,
    ai_temperature: props.settings.ai_temperature ?? 0.3,
    ai_requests_per_minute: props.settings.ai_requests_per_minute ?? 10,
    ai_log_content: !!props.settings.ai_log_content,
});

const activeConnections = computed(() => props.connections.filter((c) => c.is_active));
const canEnable = computed(() => activeConnections.value.length > 0);

function saveSettings() {
    settingsForm.post(url('escalated.admin.settings.ai.update', ''), { preserveScroll: true });
}

const featureToggles = [
    { key: 'ai_feature_suggest_reply', label: 'feature_suggest_reply', help: 'feature_suggest_reply_help' },
    { key: 'ai_feature_summarize', label: 'feature_summarize', help: 'feature_summarize_help' },
    { key: 'ai_feature_rewrite', label: 'feature_rewrite', help: 'feature_rewrite_help' },
];
const privacyToggles = [
    { key: 'ai_include_internal_notes', label: 'include_internal_notes', help: 'include_internal_notes_help' },
    { key: 'ai_include_customer_email', label: 'include_customer_email', help: '' },
    { key: 'ai_knowledge_base', label: 'knowledge_base', help: 'knowledge_base_help' },
    { key: 'ai_log_content', label: 'log_content', help: 'log_content_help' },
];

// --- Connections ---------------------------------------------------------------
const editing = ref(null); // null, 'new' or a connection id
const connectionForm = useForm({
    name: '',
    driver: 'openai_compatible',
    base_url: '',
    api_key: '',
    clear_api_key: false,
    model: '',
    is_active: true,
});
const preset = ref('openai');
const editingConnection = computed(() =>
    typeof editing.value === 'number' ? props.connections.find((c) => c.id === editing.value) || null : null,
);
const check = reactive({ busy: '', ok: null, message: '', models: [] });

function resetCheck() {
    Object.assign(check, { busy: '', ok: null, message: '', models: [] });
}

function applyPreset(key) {
    const previous = AI_PRESETS.find((p) => p.key === preset.value);
    const next = AI_PRESETS.find((p) => p.key === key);
    preset.value = key;
    if (!next) return;
    connectionForm.driver = next.driver;
    if (key !== 'custom') connectionForm.base_url = next.baseUrl;
    if (!connectionForm.name || connectionForm.name === previous?.label) {
        connectionForm.name = key === 'custom' ? '' : next.label;
    }
    resetCheck();
}

function startAdd() {
    connectionForm.reset();
    connectionForm.clearErrors();
    preset.value = '';
    applyPreset('openai');
    editing.value = 'new';
}

function startEdit(connection) {
    connectionForm.clearErrors();
    Object.assign(connectionForm, {
        name: connection.name,
        driver: connection.driver,
        base_url: connection.base_url,
        api_key: '',
        clear_api_key: false,
        model: connection.model,
        is_active: !!connection.is_active,
    });
    preset.value = presetFor(connection.driver, connection.base_url);
    resetCheck();
    editing.value = connection.id;
}

function cancelEdit() {
    editing.value = null;
    resetCheck();
}

function saveConnection() {
    const options = { preserveScroll: true, onSuccess: () => cancelEdit() };
    if (editing.value === 'new') {
        connectionForm.post(url('escalated.admin.settings.ai.connections.store', '/connections'), options);
    } else {
        connectionForm.put(
            url('escalated.admin.settings.ai.connections.update', `/connections/${editing.value}`, editing.value),
            options,
        );
    }
}

function deleteConnection(connection) {
    if (
        typeof window !== 'undefined' &&
        !window.confirm(t('ai_assist.admin.delete_confirm', { name: connection.name }))
    )
        return;
    router.delete(
        url('escalated.admin.settings.ai.connections.destroy', `/connections/${connection.id}`, connection.id),
        {
            preserveScroll: true,
        },
    );
}

function checkPayload() {
    const payload = {
        driver: connectionForm.driver,
        base_url: connectionForm.base_url,
        api_key: connectionForm.clear_api_key ? '' : connectionForm.api_key,
        model: connectionForm.model,
    };
    if (editingConnection.value && !connectionForm.clear_api_key) payload.connection_id = editingConnection.value.id;
    return payload;
}

async function testConnection() {
    if (check.busy) return;
    check.busy = 'test';
    check.ok = null;
    check.message = '';
    try {
        const data = await postAi(url('escalated.admin.settings.ai.test', '/test'), checkPayload());
        check.ok = !!data.ok;
        check.message = data.message || '';
    } catch (error) {
        check.ok = false;
        check.message = error?.message || t('ai_assist.admin.request_failed');
    } finally {
        check.busy = '';
    }
}

async function fetchModels() {
    if (check.busy) return;
    check.busy = 'models';
    check.ok = null;
    check.message = '';
    try {
        const data = await postAi(url('escalated.admin.settings.ai.models', '/models'), checkPayload());
        check.models = Array.isArray(data.models) ? data.models : [];
        check.ok = true;
        check.message = check.models.length
            ? t('ai_assist.admin.models_found', { count: check.models.length })
            : t('ai_assist.admin.models_none');
    } catch (error) {
        check.ok = false;
        check.message = error?.message || t('ai_assist.admin.request_failed');
    } finally {
        check.busy = '';
    }
}

function driverLabel(driver) {
    const label = t(`ai_assist.admin.driver_${driver}`);
    return label.startsWith('ai_assist.') ? driver : label;
}

// --- Usage ---------------------------------------------------------------------
const usageRows = ref(props.usage);
const usageLoading = ref(false);

async function refreshUsage() {
    if (usageLoading.value) return;
    usageLoading.value = true;
    try {
        const data = await postAi(url('escalated.admin.settings.ai.usage', '/usage'), {}, { method: 'GET' });
        if (Array.isArray(data.data)) usageRows.value = data.data;
    } catch {
        // keep the rows already shown
    } finally {
        usageLoading.value = false;
    }
}

function featureLabel(feature) {
    const label = t(`ai_assist.admin.feature_${feature}`);
    return label.startsWith('ai_assist.') ? feature : label;
}

function when(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function tokens(row) {
    const input = row.input_tokens ?? '–';
    const output = row.output_tokens ?? '–';
    return `${input} / ${output}`;
}

function duration(ms) {
    if (ms === null || ms === undefined) return '';
    return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`;
}

// --- Shared classes ------------------------------------------------------------
const card = 'rounded-xl border border-[var(--esc-panel-border)] bg-[var(--esc-panel-surface)] p-6';
const heading = 'mb-1 text-sm font-semibold text-[var(--esc-panel-text)]';
const intro = 'mb-5 text-xs text-[var(--esc-panel-text-muted)]';
const labelClass = 'block text-sm font-medium text-[var(--esc-panel-text-secondary)]';
const helpClass = 'mt-0.5 text-xs text-[var(--esc-panel-text-muted)]';
const input =
    'mt-1.5 w-full rounded-lg border border-[var(--esc-panel-border-input)] bg-[var(--esc-panel-surface-alt)] px-3 py-2 text-sm text-[var(--esc-panel-text-secondary)] focus:border-[var(--esc-panel-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--esc-panel-accent)]';
const secondaryButton =
    'rounded-md border border-[var(--esc-panel-border-input)] px-2.5 py-1.5 text-xs text-[var(--esc-panel-text-secondary)] hover:bg-[var(--esc-panel-surface-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--esc-panel-accent)] disabled:opacity-50';
const primaryButton =
    'rounded-lg bg-[var(--esc-panel-accent)] px-4 py-2 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--esc-panel-accent)] focus-visible:ring-offset-2 disabled:opacity-50';
const errorText = 'mt-1 text-xs text-[var(--esc-danger)]';

function switchClass(on) {
    return [
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--esc-panel-accent)] disabled:cursor-not-allowed disabled:opacity-50',
        on ? 'bg-emerald-500' : 'bg-neutral-700',
    ];
}

function knobClass(on) {
    return [
        'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition-transform',
        on ? 'translate-x-5' : 'translate-x-0',
    ];
}
</script>

<template>
    <EscalatedLayout :title="t('ai_assist.admin.title')">
        <div class="mx-auto max-w-3xl space-y-6" data-testid="esc-ai-admin">
            <!-- On / off -->
            <section :class="card">
                <div class="flex items-start justify-between gap-4">
                    <div>
                        <h3 id="esc-ai-enabled-label" :class="heading">{{ t('ai_assist.admin.enabled') }}</h3>
                        <p class="text-xs text-[var(--esc-panel-text-muted)]">{{ t('ai_assist.admin.intro') }}</p>
                        <p class="mt-1 text-xs text-[var(--esc-panel-text-muted)]">
                            {{ t('ai_assist.admin.enabled_help') }}
                        </p>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-labelledby="esc-ai-enabled-label"
                        :aria-checked="settingsForm.ai_enabled ? 'true' : 'false'"
                        :disabled="!settingsForm.ai_enabled && !canEnable"
                        :class="switchClass(settingsForm.ai_enabled)"
                        data-testid="esc-ai-enabled"
                        @click="settingsForm.ai_enabled = !settingsForm.ai_enabled"
                    >
                        <span :class="knobClass(settingsForm.ai_enabled)" />
                    </button>
                </div>
                <p
                    v-if="!canEnable"
                    class="mt-3 text-xs text-[var(--esc-warning)]"
                    data-testid="esc-ai-needs-connection"
                >
                    {{ t('ai_assist.admin.needs_connection') }}
                </p>
                <p v-if="settingsForm.errors.ai_enabled" :class="errorText">{{ settingsForm.errors.ai_enabled }}</p>

                <div v-if="connections.length" class="mt-5">
                    <label for="esc-ai-default-connection" :class="labelClass">{{
                        t('ai_assist.admin.default_connection')
                    }}</label>
                    <select
                        id="esc-ai-default-connection"
                        v-model="settingsForm.ai_default_connection_id"
                        :class="[input, 'sm:w-80']"
                        data-testid="esc-ai-default-connection"
                    >
                        <option :value="null">{{ t('ai_assist.admin.default_connection_auto') }}</option>
                        <option v-for="connection in connections" :key="connection.id" :value="connection.id">
                            {{ connection.name }}{{ connection.is_active ? '' : ` (${t('ai_assist.admin.inactive')})` }}
                        </option>
                    </select>
                    <p v-if="settingsForm.errors.ai_default_connection_id" :class="errorText">
                        {{ settingsForm.errors.ai_default_connection_id }}
                    </p>
                </div>
            </section>

            <!-- Connections -->
            <section :class="card" data-testid="esc-ai-connections">
                <div class="flex items-start justify-between gap-4">
                    <div>
                        <h3 :class="heading">{{ t('ai_assist.admin.connections') }}</h3>
                        <p :class="intro">{{ t('ai_assist.admin.connections_intro') }}</p>
                    </div>
                    <button
                        v-if="editing === null"
                        type="button"
                        :class="secondaryButton"
                        data-testid="esc-ai-add-connection"
                        @click="startAdd"
                    >
                        {{ t('ai_assist.admin.add_connection') }}
                    </button>
                </div>

                <ul v-if="connections.length" class="divide-y divide-[var(--esc-panel-border)]">
                    <li
                        v-for="connection in connections"
                        :key="connection.id"
                        class="flex flex-wrap items-start gap-3 py-3"
                        :data-testid="`esc-ai-connection-${connection.id}`"
                    >
                        <div class="min-w-0 flex-1">
                            <p
                                class="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--esc-panel-text)]"
                            >
                                {{ connection.name }}
                                <span
                                    :class="[
                                        'text-xs font-normal',
                                        connection.is_active
                                            ? 'text-[var(--esc-success)]'
                                            : 'text-[var(--esc-panel-text-muted)]',
                                    ]"
                                    >{{
                                        connection.is_active
                                            ? t('ai_assist.admin.active')
                                            : t('ai_assist.admin.inactive')
                                    }}</span
                                >
                            </p>
                            <p class="mt-0.5 break-all text-xs text-[var(--esc-panel-text-muted)]">
                                {{ driverLabel(connection.driver) }} · {{ connection.base_url }} ·
                                {{ connection.model }}
                            </p>
                            <p class="mt-0.5 text-xs text-[var(--esc-panel-text-muted)]" data-testid="esc-ai-key-state">
                                {{
                                    connection.api_key_set
                                        ? t('ai_assist.admin.api_key_set')
                                        : t('ai_assist.admin.api_key_not_set')
                                }}
                            </p>
                        </div>
                        <div v-if="editing === null" class="flex shrink-0 gap-2">
                            <button type="button" :class="secondaryButton" @click="startEdit(connection)">
                                {{ t('ai_assist.admin.edit') }}
                            </button>
                            <button
                                type="button"
                                :class="[secondaryButton, 'text-[var(--esc-danger)]']"
                                @click="deleteConnection(connection)"
                            >
                                {{ t('ai_assist.admin.delete') }}
                            </button>
                        </div>
                    </li>
                </ul>
                <p v-else-if="editing === null" class="text-sm text-[var(--esc-panel-text-muted)]">
                    {{ t('ai_assist.admin.no_connections') }}
                </p>

                <!-- Add / edit -->
                <form
                    v-if="editing !== null"
                    class="mt-4 space-y-4 rounded-lg border border-[var(--esc-panel-border)] bg-[var(--esc-panel-surface-alt)] p-4"
                    data-testid="esc-ai-connection-form"
                    @submit.prevent="saveConnection"
                >
                    <h4 class="text-sm font-semibold text-[var(--esc-panel-text)]">
                        {{
                            editing === 'new'
                                ? t('ai_assist.admin.add_connection')
                                : t('ai_assist.admin.edit_connection')
                        }}
                    </h4>

                    <div class="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label for="esc-ai-preset" :class="labelClass">{{ t('ai_assist.admin.preset') }}</label>
                            <select
                                id="esc-ai-preset"
                                :value="preset"
                                :class="input"
                                data-testid="esc-ai-preset"
                                @change="applyPreset($event.target.value)"
                            >
                                <option
                                    v-for="option in AI_PRESETS.filter((p) => drivers.includes(p.driver))"
                                    :key="option.key"
                                    :value="option.key"
                                >
                                    {{ option.label }}
                                </option>
                            </select>
                        </div>
                        <div>
                            <label for="esc-ai-name" :class="labelClass">{{ t('ai_assist.admin.name') }}</label>
                            <input
                                id="esc-ai-name"
                                v-model="connectionForm.name"
                                type="text"
                                maxlength="100"
                                required
                                :class="input"
                                data-testid="esc-ai-name"
                            />
                            <p v-if="connectionForm.errors.name" :class="errorText">{{ connectionForm.errors.name }}</p>
                        </div>
                        <div>
                            <label for="esc-ai-driver" :class="labelClass">{{ t('ai_assist.admin.driver') }}</label>
                            <select
                                id="esc-ai-driver"
                                v-model="connectionForm.driver"
                                :class="input"
                                data-testid="esc-ai-driver"
                            >
                                <option v-for="driver in drivers" :key="driver" :value="driver">
                                    {{ driverLabel(driver) }}
                                </option>
                            </select>
                            <p v-if="connectionForm.errors.driver" :class="errorText">
                                {{ connectionForm.errors.driver }}
                            </p>
                        </div>
                        <div>
                            <label for="esc-ai-base-url" :class="labelClass">{{ t('ai_assist.admin.base_url') }}</label>
                            <input
                                id="esc-ai-base-url"
                                v-model="connectionForm.base_url"
                                type="url"
                                maxlength="500"
                                required
                                :class="input"
                                data-testid="esc-ai-base-url"
                            />
                            <p v-if="connectionForm.errors.base_url" :class="errorText">
                                {{ connectionForm.errors.base_url }}
                            </p>
                        </div>
                        <div class="sm:col-span-2">
                            <label for="esc-ai-api-key" :class="labelClass">{{ t('ai_assist.admin.api_key') }}</label>
                            <input
                                id="esc-ai-api-key"
                                v-model="connectionForm.api_key"
                                type="password"
                                autocomplete="new-password"
                                maxlength="2000"
                                :disabled="connectionForm.clear_api_key"
                                :placeholder="
                                    editingConnection?.api_key_set
                                        ? t('ai_assist.admin.api_key_keep')
                                        : t('ai_assist.admin.api_key_optional')
                                "
                                :class="input"
                                data-testid="esc-ai-api-key"
                            />
                            <p v-if="connectionForm.errors.api_key" :class="errorText">
                                {{ connectionForm.errors.api_key }}
                            </p>
                            <label
                                v-if="editingConnection?.api_key_set"
                                class="mt-2 flex items-center gap-2 text-xs text-[var(--esc-panel-text-secondary)]"
                            >
                                <input v-model="connectionForm.clear_api_key" type="checkbox" />
                                {{ t('ai_assist.admin.api_key_clear') }}
                            </label>
                        </div>
                        <div class="sm:col-span-2">
                            <label for="esc-ai-model" :class="labelClass">{{ t('ai_assist.admin.model') }}</label>
                            <div class="flex gap-2">
                                <input
                                    id="esc-ai-model"
                                    v-model="connectionForm.model"
                                    type="text"
                                    maxlength="200"
                                    required
                                    list="esc-ai-models"
                                    :placeholder="t('ai_assist.admin.model_placeholder')"
                                    :class="input"
                                    data-testid="esc-ai-model"
                                />
                                <button
                                    type="button"
                                    :class="[secondaryButton, 'mt-1.5 shrink-0']"
                                    :disabled="!!check.busy || !connectionForm.base_url"
                                    data-testid="esc-ai-fetch-models"
                                    @click="fetchModels"
                                >
                                    {{
                                        check.busy === 'models'
                                            ? t('ai_assist.admin.fetching_models')
                                            : t('ai_assist.admin.fetch_models')
                                    }}
                                </button>
                            </div>
                            <datalist id="esc-ai-models">
                                <option v-for="model in check.models" :key="model" :value="model" />
                            </datalist>
                            <p v-if="connectionForm.errors.model" :class="errorText">
                                {{ connectionForm.errors.model }}
                            </p>
                        </div>
                    </div>

                    <label class="flex items-center gap-2 text-sm text-[var(--esc-panel-text-secondary)]">
                        <input v-model="connectionForm.is_active" type="checkbox" data-testid="esc-ai-active" />
                        {{ t('ai_assist.admin.active') }}
                    </label>

                    <p
                        v-if="check.message"
                        role="status"
                        :class="[
                            'break-words text-xs',
                            check.ok ? 'text-[var(--esc-success)]' : 'text-[var(--esc-danger)]',
                        ]"
                        data-testid="esc-ai-check-result"
                    >
                        {{ check.message }}
                    </p>

                    <div class="flex flex-wrap items-center justify-end gap-2">
                        <button
                            type="button"
                            :class="[secondaryButton, 'mr-auto']"
                            :disabled="!!check.busy || !connectionForm.base_url || !connectionForm.model"
                            data-testid="esc-ai-test"
                            @click="testConnection"
                        >
                            {{ check.busy === 'test' ? t('ai_assist.admin.testing') : t('ai_assist.admin.test') }}
                        </button>
                        <button type="button" :class="secondaryButton" @click="cancelEdit">
                            {{ t('ai_assist.admin.cancel') }}
                        </button>
                        <button
                            type="submit"
                            :class="primaryButton"
                            :disabled="connectionForm.processing"
                            data-testid="esc-ai-save-connection"
                        >
                            {{ t('ai_assist.admin.save_connection') }}
                        </button>
                    </div>
                </form>
            </section>

            <form class="space-y-6" data-testid="esc-ai-settings-form" @submit.prevent="saveSettings">
                <!-- Features -->
                <section :class="card">
                    <h3 :class="[heading, 'mb-4']">{{ t('ai_assist.admin.features') }}</h3>
                    <div class="space-y-4">
                        <div
                            v-for="toggle in featureToggles"
                            :key="toggle.key"
                            class="flex items-start justify-between gap-4"
                        >
                            <div>
                                <p
                                    :id="`esc-${toggle.key}`"
                                    class="text-sm font-medium text-[var(--esc-panel-text-secondary)]"
                                >
                                    {{ t(`ai_assist.admin.${toggle.label}`) }}
                                </p>
                                <p :class="helpClass">{{ t(`ai_assist.admin.${toggle.help}`) }}</p>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                :aria-labelledby="`esc-${toggle.key}`"
                                :aria-checked="settingsForm[toggle.key] ? 'true' : 'false'"
                                :class="switchClass(settingsForm[toggle.key])"
                                :data-testid="`esc-${toggle.key}`"
                                @click="settingsForm[toggle.key] = !settingsForm[toggle.key]"
                            >
                                <span :class="knobClass(settingsForm[toggle.key])" />
                            </button>
                        </div>
                    </div>
                </section>

                <!-- Instructions -->
                <section :class="card">
                    <label for="esc-ai-instructions" :class="heading">{{ t('ai_assist.admin.instructions') }}</label>
                    <p :class="helpClass">{{ t('ai_assist.admin.instructions_help') }}</p>
                    <textarea
                        id="esc-ai-instructions"
                        v-model="settingsForm.ai_instructions"
                        rows="5"
                        maxlength="5000"
                        :placeholder="t('ai_assist.admin.instructions_placeholder')"
                        :class="input"
                        data-testid="esc-ai-instructions"
                    ></textarea>
                    <p v-if="settingsForm.errors.ai_instructions" :class="errorText">
                        {{ settingsForm.errors.ai_instructions }}
                    </p>
                </section>

                <!-- What is sent -->
                <section :class="card">
                    <h3 :class="heading">{{ t('ai_assist.admin.privacy') }}</h3>
                    <p :class="intro">{{ t('ai_assist.admin.privacy_intro') }}</p>
                    <div class="space-y-4">
                        <div
                            v-for="toggle in privacyToggles"
                            :key="toggle.key"
                            class="flex items-start justify-between gap-4"
                        >
                            <div>
                                <p
                                    :id="`esc-${toggle.key}`"
                                    class="text-sm font-medium text-[var(--esc-panel-text-secondary)]"
                                >
                                    {{ t(`ai_assist.admin.${toggle.label}`) }}
                                </p>
                                <p v-if="toggle.help" :class="helpClass">{{ t(`ai_assist.admin.${toggle.help}`) }}</p>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                :aria-labelledby="`esc-${toggle.key}`"
                                :aria-checked="settingsForm[toggle.key] ? 'true' : 'false'"
                                :class="switchClass(settingsForm[toggle.key])"
                                :data-testid="`esc-${toggle.key}`"
                                @click="settingsForm[toggle.key] = !settingsForm[toggle.key]"
                            >
                                <span :class="knobClass(settingsForm[toggle.key])" />
                            </button>
                        </div>
                    </div>
                </section>

                <!-- Limits -->
                <section :class="card">
                    <h3 :class="[heading, 'mb-4']">{{ t('ai_assist.admin.limits') }}</h3>
                    <div class="grid gap-4 sm:grid-cols-3">
                        <div>
                            <label for="esc-ai-max-tokens" :class="labelClass">{{
                                t('ai_assist.admin.max_output_tokens')
                            }}</label>
                            <input
                                id="esc-ai-max-tokens"
                                v-model.number="settingsForm.ai_max_output_tokens"
                                type="number"
                                min="50"
                                max="32000"
                                :class="input"
                            />
                            <p v-if="settingsForm.errors.ai_max_output_tokens" :class="errorText">
                                {{ settingsForm.errors.ai_max_output_tokens }}
                            </p>
                        </div>
                        <div>
                            <label for="esc-ai-temperature" :class="labelClass">{{
                                t('ai_assist.admin.temperature')
                            }}</label>
                            <input
                                id="esc-ai-temperature"
                                v-model.number="settingsForm.ai_temperature"
                                type="number"
                                min="0"
                                max="2"
                                step="0.1"
                                :class="input"
                            />
                            <p :class="helpClass">{{ t('ai_assist.admin.temperature_help') }}</p>
                            <p v-if="settingsForm.errors.ai_temperature" :class="errorText">
                                {{ settingsForm.errors.ai_temperature }}
                            </p>
                        </div>
                        <div>
                            <label for="esc-ai-rpm" :class="labelClass">{{
                                t('ai_assist.admin.requests_per_minute')
                            }}</label>
                            <input
                                id="esc-ai-rpm"
                                v-model.number="settingsForm.ai_requests_per_minute"
                                type="number"
                                min="1"
                                max="600"
                                :class="input"
                            />
                            <p v-if="settingsForm.errors.ai_requests_per_minute" :class="errorText">
                                {{ settingsForm.errors.ai_requests_per_minute }}
                            </p>
                        </div>
                    </div>
                </section>

                <div class="flex justify-end">
                    <button
                        type="submit"
                        :class="primaryButton"
                        :disabled="settingsForm.processing"
                        data-testid="esc-ai-save"
                    >
                        {{ settingsForm.processing ? t('ai_assist.admin.saving') : t('ai_assist.admin.save') }}
                    </button>
                </div>
            </form>

            <!-- Usage -->
            <section :class="card" data-testid="esc-ai-usage">
                <div class="flex items-start justify-between gap-4">
                    <div>
                        <h3 :class="heading">{{ t('ai_assist.admin.usage') }}</h3>
                        <p :class="intro">{{ t('ai_assist.admin.usage_intro') }}</p>
                    </div>
                    <button
                        type="button"
                        :class="secondaryButton"
                        :disabled="usageLoading"
                        data-testid="esc-ai-usage-refresh"
                        @click="refreshUsage"
                    >
                        {{ t('ai_assist.admin.refresh') }}
                    </button>
                </div>
                <div v-if="usageRows.length" class="-mx-6 overflow-x-auto">
                    <table class="w-full min-w-[720px] text-left text-xs">
                        <thead class="text-[var(--esc-panel-text-muted)]">
                            <tr class="border-b border-[var(--esc-panel-border)]">
                                <th scope="col" class="px-6 py-2 font-medium">{{ t('ai_assist.admin.col_when') }}</th>
                                <th scope="col" class="px-2 py-2 font-medium">{{ t('ai_assist.admin.col_agent') }}</th>
                                <th scope="col" class="px-2 py-2 font-medium">
                                    {{ t('ai_assist.admin.col_feature') }}
                                </th>
                                <th scope="col" class="px-2 py-2 font-medium">
                                    {{ t('ai_assist.admin.col_connection') }}
                                </th>
                                <th scope="col" class="px-2 py-2 font-medium">{{ t('ai_assist.admin.col_model') }}</th>
                                <th scope="col" class="px-2 py-2 text-right font-medium">
                                    {{ t('ai_assist.admin.col_tokens') }}
                                </th>
                                <th scope="col" class="px-2 py-2 text-right font-medium">
                                    {{ t('ai_assist.admin.col_duration') }}
                                </th>
                                <th scope="col" class="px-6 py-2 font-medium">{{ t('ai_assist.admin.col_status') }}</th>
                            </tr>
                        </thead>
                        <tbody class="text-[var(--esc-panel-text-secondary)]">
                            <tr
                                v-for="row in usageRows"
                                :key="row.id"
                                class="border-b border-[var(--esc-panel-border)] last:border-b-0 align-top"
                            >
                                <td class="whitespace-nowrap px-6 py-2">
                                    <time :datetime="row.created_at">{{ when(row.created_at) }}</time>
                                </td>
                                <td class="px-2 py-2">{{ row.agent || '–' }}</td>
                                <td class="px-2 py-2">{{ featureLabel(row.feature) }}</td>
                                <td class="px-2 py-2">{{ row.connection || '–' }}</td>
                                <td class="break-all px-2 py-2">{{ row.model || '–' }}</td>
                                <td class="whitespace-nowrap px-2 py-2 text-right tabular-nums">{{ tokens(row) }}</td>
                                <td class="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                                    {{ duration(row.duration_ms) }}
                                </td>
                                <td class="px-6 py-2">
                                    <span
                                        :class="
                                            row.status === 'success'
                                                ? 'text-[var(--esc-success)]'
                                                : 'text-[var(--esc-danger)]'
                                        "
                                        >{{
                                            row.status === 'success'
                                                ? t('ai_assist.admin.status_success')
                                                : t('ai_assist.admin.status_error')
                                        }}</span
                                    >
                                    <span
                                        v-if="row.error"
                                        class="block break-words text-[var(--esc-panel-text-muted)]"
                                        >{{ row.error }}</span
                                    >
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p v-else class="text-sm text-[var(--esc-panel-text-muted)]">{{ t('ai_assist.admin.usage_empty') }}</p>
            </section>
        </div>
    </EscalatedLayout>
</template>
