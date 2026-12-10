<script setup>
import { ref } from 'vue';
import { useI18n } from '../composables/useI18n';
import { postAi } from '../utils/aiAssist';
import PanelIcon from './PanelIcon.vue';

/**
 * AI assist "Summarize" in the ticket sidebar. Nothing is requested until the
 * agent asks, and the summary is not saved: it lasts while the ticket is open.
 */
const props = defineProps({
    /** Where to POST for `{ summary }`. */
    url: { type: String, required: true },
});

const { t } = useI18n();
const summary = ref('');
const loading = ref(false);
const error = ref('');

async function summarize() {
    if (loading.value) return;
    loading.value = true;
    error.value = '';
    try {
        const data = await postAi(props.url);
        if (typeof data?.summary !== 'string' || !data.summary.trim()) throw new Error('');
        summary.value = data.summary.trim();
    } catch (e) {
        error.value =
            e?.status === 429 ? t('ai_assist.composer.rate_limited') : e?.message || t('ai_assist.summary.failed');
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <section class="border-b border-[var(--esc-panel-border)] px-4 py-3" data-testid="esc-ai-summary">
        <div class="flex items-center justify-between gap-2">
            <h3 class="flex items-center gap-1.5 text-[12px] font-medium text-[var(--esc-panel-text-tertiary)]">
                <PanelIcon name="sparkles" class="h-3.5 w-3.5" />
                {{ t('ai_assist.summary.title') }}
            </h3>
            <button
                type="button"
                :disabled="loading"
                :aria-busy="loading ? 'true' : undefined"
                class="flex h-7 items-center gap-1 rounded-[var(--esc-radius,6px)] border border-[var(--esc-panel-border-input)] px-2 text-[12px] text-[var(--esc-panel-text-secondary)] hover:bg-[var(--esc-panel-hover)] hover:text-[var(--esc-panel-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--esc-panel-accent)] disabled:cursor-not-allowed disabled:opacity-60"
                data-testid="esc-ai-summarize"
                @click="summarize"
            >
                <template v-if="loading">{{ t('ai_assist.summary.loading') }}</template>
                <template v-else-if="summary">{{ t('ai_assist.summary.refresh') }}</template>
                <template v-else>{{ t('ai_assist.summary.summarize') }}</template>
            </button>
        </div>
        <p
            v-if="summary"
            class="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-[var(--esc-panel-text)]"
            aria-live="polite"
            data-testid="esc-ai-summary-text"
        >
            {{ summary }}
        </p>
        <p v-else-if="!error" class="mt-1.5 text-[12px] text-[var(--esc-panel-text-tertiary)]">
            {{ t('ai_assist.summary.hint') }}
        </p>
        <p
            v-if="error"
            role="alert"
            class="mt-2 flex items-start gap-1.5 text-[12px] text-[var(--esc-sla-breach)]"
            data-testid="esc-ai-summary-error"
        >
            <PanelIcon name="warning" class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{{ error }}</span>
        </p>
    </section>
</template>
