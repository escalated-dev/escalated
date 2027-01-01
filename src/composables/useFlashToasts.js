import { onMounted, onScopeDispose, watch } from 'vue';
import { usePage } from '@inertiajs/vue3';
import { readFlash } from '../utils/flash';
import { toast } from './useAgentToasts';

/**
 * Raises a toast for the `success`, `message` or `error` the backend flashed.
 * Each Inertia visit brings a new props object. AgentToasts shows the toasts.
 *
 * A partial reload (the inbox counts, say) keeps the props it did not ask for,
 * the last flash among them, so there only a changed flash is a new message.
 *
 * Nothing is raised before mounting: on a server the queue is shared by every
 * visitor.
 */
export function useFlashToasts(enabled = () => true) {
    const page = usePage();
    const partial = trackPartialReloads();
    let shown = '';
    function show() {
        const { success, message, error } = readFlash(page);
        const current = JSON.stringify([success, message, error]);
        const repeated = partial() && current === shown;
        shown = current;
        if (repeated || !enabled()) return;
        if (success || message) toast(success || message, 'success');
        if (error) toast(error, 'error');
    }
    onMounted(show);
    watch(() => [page.props, page.flash], show);
}

/** Whether every visit under way is a partial reload. */
function trackPartialReloads() {
    const visits = new Map();
    const start = ({ detail: { visit } }) => visits.set(visit, Boolean(visit.only?.length || visit.except?.length));
    const finish = ({ detail: { visit } }) => visits.delete(visit);
    if (typeof document !== 'undefined') {
        document.addEventListener('inertia:start', start);
        document.addEventListener('inertia:finish', finish);
        onScopeDispose(() => {
            document.removeEventListener('inertia:start', start);
            document.removeEventListener('inertia:finish', finish);
        });
    }
    return () => visits.size > 0 && [...visits.values()].every(Boolean);
}
