import { onMounted, onScopeDispose, watch } from 'vue';
import { usePage } from '@inertiajs/vue3';
import { readFlash } from '../utils/flash';
import { toast } from './useAgentToasts';

/**
 * Raises a toast for the `success`, `message` or `error` the backend flashed.
 * Each Inertia visit brings a new props object. AgentToasts shows the toasts.
 *
 * A partial reload (the inbox counts, say) keeps the props it did not ask for,
 * the last flash among them. So a flash that did not change waits for the end
 * of the visit that brought it, and is a new message unless that was a partial
 * reload. Inertia ends a visit right after it updates the page.
 *
 * Nothing is raised before mounting: on a server the queue is shared by every
 * visitor.
 */
export function useFlashToasts(enabled = () => true) {
    const page = usePage();
    const visits = new Set();
    let shown = '';
    let waiting = null;

    function raise({ success, message, error }) {
        if (success || message) toast(success || message, 'success');
        if (error) toast(error, 'error');
    }

    function show() {
        const flash = readFlash(page);
        const current = JSON.stringify([flash.success, flash.message, flash.error]);
        const repeated = current === shown;
        shown = current;
        waiting = null;
        if (!enabled()) return;
        if (repeated && visits.size) waiting = flash;
        else raise(flash);
    }

    function onStart({ detail: { visit } }) {
        visits.add(visit);
    }

    function onFinish({ detail: { visit } }) {
        visits.delete(visit);
        if (waiting && !visit.only?.length && !visit.except?.length) raise(waiting);
        waiting = null;
    }

    onMounted(() => {
        document.addEventListener('inertia:start', onStart);
        document.addEventListener('inertia:finish', onFinish);
        show();
    });
    watch(() => [page.props, page.flash], show);
    onScopeDispose(() => {
        if (typeof document === 'undefined') return;
        document.removeEventListener('inertia:start', onStart);
        document.removeEventListener('inertia:finish', onFinish);
    });
}
