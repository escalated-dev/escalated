<script setup>
import EscalatedLayout from '../../../components/EscalatedLayout.vue';
import { Link, useForm, usePage } from '@inertiajs/vue3';
import { computed, getCurrentInstance } from 'vue';
import { useI18n } from '../../../composables/useI18n';

const props = defineProps({
    /** `{mcp_enabled, mcp_allow_customer_replies, mcp_allow_ticket_updates}` */
    settings: { type: Object, default: () => ({}) },
    /** The MCP endpoint URL. */
    mcp_url: { type: String, default: '' },
    /** The agents' "Connect an AI assistant" page. */
    connect_url: { type: String, default: null },
    /** Where the form posts. */
    update_url: { type: String, required: true },
});

const { t } = useI18n();

const form = useForm({
    mcp_enabled: props.settings?.mcp_enabled === true,
    mcp_allow_customer_replies: props.settings?.mcp_allow_customer_replies === true,
    mcp_allow_ticket_updates: props.settings?.mcp_allow_ticket_updates !== false,
});

const toggles = [
    { key: 'mcp_enabled', label: 'mcp.admin.enabled', help: 'mcp.admin.enabled_help' },
    { key: 'mcp_allow_customer_replies', label: 'mcp.admin.allow_replies', help: 'mcp.admin.allow_replies_help' },
    { key: 'mcp_allow_ticket_updates', label: 'mcp.admin.allow_updates', help: 'mcp.admin.allow_updates_help' },
];

// Not every backend names its settings page escalated.admin.settings, and a
// Ziggy-style route() throws on an unknown name, which would stop the page
// rendering. Fall back to the documented path.
const instance = getCurrentInstance();
const page = usePage();
function settingsUrl() {
    const helper = instance?.proxy?.route ?? (typeof window !== 'undefined' ? window.route : undefined);
    try {
        const url = typeof helper === 'function' ? helper('escalated.admin.settings') : '';
        if (typeof url === 'string' && url && url !== '#') return url;
    } catch {
        // not registered: fall through
    }
    const prefix = page?.props?.escalated?.prefix || 'support';
    return `${prefix.startsWith('/') ? prefix : `/${prefix}`}/admin/settings`;
}
// Evaluated at render, once the app's global route() helper is in place.
const backUrl = computed(settingsUrl);

function submit() {
    form.post(props.update_url, { preserveScroll: true });
}
</script>

<template>
    <EscalatedLayout :title="t('mcp.admin.title')">
        <div class="mx-auto max-w-2xl">
            <div class="mb-6">
                <Link
                    :href="backUrl"
                    data-testid="mcp-admin-back"
                    class="text-sm text-[var(--esc-panel-text-muted)] hover:text-[var(--esc-panel-text-secondary)]"
                >
                    &larr; {{ t('mcp.admin.back') }}
                </Link>
            </div>

            <div class="rounded-xl border border-[var(--esc-panel-border)] bg-[var(--esc-panel-surface)] p-6">
                <h2 class="text-lg font-semibold text-[var(--esc-panel-text-secondary)]">{{ t('mcp.admin.title') }}</h2>
                <p class="mt-1 text-sm text-[var(--esc-panel-text-muted)]">{{ t('mcp.admin.intro') }}</p>

                <form class="mt-6 space-y-5" @submit.prevent="submit">
                    <div
                        v-if="form.hasErrors"
                        role="alert"
                        class="rounded-lg border border-red-400/40 p-3 text-sm text-red-500"
                    >
                        <p v-for="(message, key) in form.errors" :key="key">{{ message }}</p>
                    </div>

                    <label
                        v-for="toggle in toggles"
                        :key="toggle.key"
                        :class="toggle.key !== 'mcp_enabled' && !form.mcp_enabled ? 'opacity-60' : ''"
                        class="flex cursor-pointer items-start gap-3"
                    >
                        <input
                            v-model="form[toggle.key]"
                            type="checkbox"
                            :data-testid="`mcp-setting-${toggle.key}`"
                            class="mt-0.5 h-4 w-4 rounded border-[var(--esc-panel-border-input)] bg-[var(--esc-panel-surface-alt)] text-[var(--esc-panel-accent)] focus:ring-[var(--esc-panel-accent)]/20"
                        />
                        <span>
                            <span class="block text-sm font-medium text-[var(--esc-panel-text-secondary)]">
                                {{ t(toggle.label) }}
                            </span>
                            <span class="mt-0.5 block text-xs text-[var(--esc-panel-text-muted)]">{{
                                t(toggle.help)
                            }}</span>
                        </span>
                    </label>

                    <div v-if="mcp_url" class="border-t border-[var(--esc-panel-border)] pt-5">
                        <span class="block text-xs font-medium text-[var(--esc-panel-text-tertiary)]">
                            {{ t('mcp.admin.endpoint') }}
                        </span>
                        <code
                            data-testid="mcp-admin-url"
                            class="mt-1 block break-all font-mono text-sm text-[var(--esc-panel-text-secondary)]"
                            >{{ mcp_url }}</code
                        >
                        <a
                            v-if="connect_url && settings?.mcp_enabled"
                            :href="connect_url"
                            class="mt-2 inline-block text-sm text-[var(--esc-panel-accent)] hover:underline"
                        >
                            {{ t('mcp.admin.open_connect_page') }}
                        </a>
                    </div>

                    <div class="flex items-center gap-3 pt-2">
                        <button
                            type="submit"
                            :disabled="form.processing"
                            class="rounded-lg bg-gradient-to-r from-[var(--esc-panel-accent)] to-[var(--esc-panel-accent-secondary)] px-4 py-2 text-sm font-medium text-white transition-all hover:from-[var(--esc-panel-accent-hover)] hover:to-[var(--esc-panel-accent-secondary-hover)] disabled:opacity-50"
                        >
                            {{ form.processing ? t('mcp.admin.saving') : t('mcp.admin.save') }}
                        </button>
                        <span v-if="form.recentlySuccessful" class="text-sm text-[var(--esc-panel-text-muted)]">
                            {{ t('mcp.admin.saved') }}
                        </span>
                    </div>
                </form>
            </div>
        </div>
    </EscalatedLayout>
</template>
