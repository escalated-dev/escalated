import { computed, inject, ref } from 'vue';
import { usePage } from '@inertiajs/vue3';

// The theme a framing page asked for (iframe embedding only). It is kept here
// because the layout remounts on every Inertia page and the theme must outlive it.
const frameThemeMode = ref(null);

export function setFrameThemeMode(mode) {
    frameThemeMode.value = mode;
}

/**
 * The panel's theme mode and whether the current page is drawn dark.
 * EscalatedLayout uses this and provides the result to everything inside it.
 */
export function usePanelTheme() {
    const page = usePage();
    const panelConfig = inject('escalated-panel', null);

    const panelMode = computed(() => frameThemeMode.value || panelConfig?.mode || 'dark');
    const isPanel = computed(
        () =>
            page.props.escalated?.embed?.enabled === true ||
            !!page.url?.includes('/admin') ||
            !!page.url?.includes('/agent'),
    );
    const isDark = computed(() => isPanel.value && panelMode.value !== 'light');

    return { panelMode, isDark };
}

/**
 * Dark mode for a page component. A page is the parent of its layout, so it
 * can't inject what the layout provides; components inside the layout can.
 */
export function usePanelDark() {
    const { isDark } = usePanelTheme();
    return inject('esc-dark', isDark);
}
