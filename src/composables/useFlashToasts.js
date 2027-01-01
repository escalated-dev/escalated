import { onMounted, toRaw, watch } from 'vue';
import { usePage } from '@inertiajs/vue3';
import { toast } from './useAgentToasts';

const SHOWN = Symbol('shown');

// Going back or forward restores a page with the message it once brought. That
// lasts until the page is there (`navigate`) or a new visit starts.
let listening = false;
let restoring = false;
function watchHistory() {
    if (listening) return;
    listening = true;
    window.addEventListener('popstate', () => (restoring = true));
    for (const event of ['start', 'navigate']) {
        document.addEventListener(`inertia:${event}`, () => (restoring = false));
    }
}

/**
 * Raises a toast for the `success`, `message` or `error` the backend flashed.
 * AgentToasts shows the toasts.
 *
 * A flash object is marked once its message was shown. A partial reload (the
 * inbox counts, say) keeps the marked object, while a message the backend sends
 * comes in a new one, even when it says the same.
 *
 * Nothing is raised before mounting: on a server the queue is shared by every
 * visitor.
 */
export function useFlashToasts(enabled = () => true) {
    const page = usePage();

    function show() {
        if (!enabled()) return;
        // Inertia 3's own flash values take precedence over the shared prop.
        const fresh = {};
        for (const flash of [toRaw(page.props?.flash), toRaw(page.flash)]) {
            if (!flash || typeof flash !== 'object') continue;
            const texts = JSON.stringify([flash.success, flash.message, flash.error]);
            if (flash[SHOWN] === texts) continue;
            flash[SHOWN] = texts;
            Object.assign(fresh, flash);
        }
        if (restoring) return;
        const { success, message, error } = fresh;
        if (success || message) toast(success || message, 'success');
        if (error) toast(error, 'error');
    }

    onMounted(() => {
        watchHistory();
        show();
    });
    watch(() => [page.props, page.flash], show);
}
