import { watch } from 'vue';
import { usePage } from '@inertiajs/vue3';
import { readFlash } from '../utils/flash';
import { toast } from './useAgentToasts';

/**
 * Raises a toast for the `success`, `message` or `error` the backend flashed.
 * Each Inertia visit brings a new props object. AgentToasts shows the toasts.
 */
export function useFlashToasts(enabled = () => true) {
    const page = usePage();
    watch(
        () => [page.props, page.flash],
        () => {
            if (!enabled()) return;
            const flash = readFlash(page);
            if (flash.success || flash.message) toast(flash.success || flash.message, 'success');
            if (flash.error) toast(flash.error, 'error');
        },
        { immediate: true },
    );
}
