import { computed, ref, shallowRef } from 'vue';
import { requestJson, routeOr } from '../utils/agentApi';

/**
 * The agent's in-app notifications (ADR 2026-11-05-agent-panel-data).
 *
 * Available when the backend shares `escalated.notifications` and has the
 * route `escalated.agent.notifications.index`; otherwise the bell is not
 * shown. The unread count starts from the shared prop. Items load when the
 * popover opens, newest first, a page at a time.
 *
 * The backend decides what is read. A read shows at once, but only while its
 * own request is open. When the last one is answered the first page and the
 * count are fetched again and replace what is here.
 */
const QUIET_MS = 1000;
const MAX_RECENT = 200;

const count = ref(0);
const rows = ref([]);
const page = ref(0);
const lastPage = ref(0);
const loading = ref(false);
const failed = ref(false);
const unreadOnly = ref(false);
/** The open read requests: `{ ids, all }`, the rows each one covers. */
const pending = shallowRef([]);

// Only the newest feed request counts. `missed` is set when something changed
// while it was open, so its answer may be out of date.
let request = 0;
let fetching = false;
let missed = false;
// Whether the last refresh was passed over for that; never two in a row.
let skipped = false;
let timer = null;
// Whether this tab has changed the count, so a page may carry an older one.
let counted = false;
// The ids of the latest broadcasts, which may be sent again.
const recent = new Set();

const items = computed(() => {
    if (!page.value) return [];
    const read = new Set(pending.value.flatMap(({ ids }) => ids));
    return rows.value.map((row) =>
        !row.read_at && read.has(row.id) ? { ...row, read_at: new Date().toISOString() } : row,
    );
});

const unreadCount = computed(() => {
    if (pending.value.some(({ all }) => all)) return items.value.filter((item) => !item.read_at).length;
    return Math.max(0, count.value - pending.value.length);
});

export function notificationRoutes() {
    return {
        index: routeOr('escalated.agent.notifications.index'),
        readAll: routeOr('escalated.agent.notifications.read-all'),
        read: (id) => routeOr('escalated.agent.notifications.read', id),
    };
}

function setCount(value) {
    if (typeof value === 'number' && value >= 0) count.value = value;
}

/** Take the count the backend shares on each page. */
export function syncNotificationCount(shared) {
    const before = count.value;
    setCount(shared?.unread_count);
    if (counted && count.value !== before) refreshSoon();
}

async function load(next = 1, { quiet = false } = {}) {
    const url = notificationRoutes().index;
    if (!url) return;
    const mine = ++request;
    // An older page does not stand in for the first page it interrupts.
    missed = fetching && next > 1;
    fetching = true;
    if (next === 1) stopTimer();
    if (!quiet) {
        loading.value = true;
        failed.value = false;
    }
    try {
        const data = await requestJson(url, {
            params: { page: next, unread: unreadOnly.value ? 1 : undefined },
        });
        if (mine !== request) return;
        skipped = quiet && missed && !skipped;
        if (skipped) return;
        const answer = Array.isArray(data?.data) ? data.data.filter((row) => row?.id != null) : [];
        const byId = new Map(next === 1 ? [] : rows.value.map((row) => [row.id, row]));
        for (const row of answer) if (!byId.has(row.id)) byId.set(row.id, row);
        rows.value = [...byId.values()];
        page.value = data?.meta?.current_page ?? next;
        lastPage.value = data?.meta?.last_page ?? next;
        setCount(data?.unread_count);
        failed.value = false;
    } catch {
        if (mine === request && !quiet) failed.value = true;
    } finally {
        if (mine === request) {
            fetching = false;
            loading.value = false;
            if (missed) refreshSoon();
        }
    }
}

function stopTimer() {
    clearTimeout(timer);
    timer = null;
}

function refresh() {
    stopTimer();
    if (fetching) missed = true;
    // The last open read asks again when it is answered.
    else if (!pending.value.length) load(1, { quiet: true });
}

/** Refresh once nothing has changed for a moment. */
function refreshSoon() {
    stopTimer();
    timer = setTimeout(refresh, QUIET_MS);
}

/** Post a read and show it while the request is open. Resolves with whether it worked. */
async function post(url, ids, all = false) {
    const read = { ids, all };
    pending.value = [...pending.value, read];
    counted = true;
    let data;
    let ok = true;
    try {
        data = await requestJson(url, { method: 'POST', body: {} });
    } catch {
        ok = false;
    }
    if (!pending.value.includes(read)) return false;
    pending.value = pending.value.filter((open) => open !== read);
    if (ok) {
        // Stands in until the fresh answer, or when that one fails.
        for (const row of rows.value) if (ids.includes(row.id)) row.read_at ||= new Date().toISOString();
        if (unreadOnly.value) rows.value = rows.value.filter((row) => !row.read_at);
        // While other reads are open, this count may or may not include them.
        setCount(pending.value.length && !all ? count.value - 1 : data?.unread_count);
    }
    refresh();
    return ok;
}

async function markRead(item) {
    if (!item || item.read_at || pending.value.some(({ ids }) => ids.includes(item.id))) return;
    const url = notificationRoutes().read(item.id);
    if (url) return post(url, [item.id]);
}

async function markAllRead() {
    const url = notificationRoutes().readAll;
    if (!url) return false;
    return post(
        url,
        rows.value.map((row) => row.id),
        true,
    );
}

/** A notification broadcast on the agent's channel. */
function receive(item) {
    if (!item || item.id == null || recent.has(item.id)) return;
    recent.add(item.id);
    if (recent.size > MAX_RECENT) recent.delete(recent.values().next().value);
    if (rows.value.some((row) => row.id === item.id)) return;
    // Before the feed is opened only the count is needed.
    if (page.value && (!unreadOnly.value || !item.read_at)) rows.value = [item, ...rows.value];
    if (!item.read_at) count.value++;
    counted = true;
    if (fetching) missed = true;
    else if (timer) refreshSoon();
}

function setUnreadOnly(value) {
    unreadOnly.value = !!value;
    rows.value = [];
    page.value = 0;
    lastPage.value = 0;
    return load(1);
}

export function resetNotifications() {
    request++;
    stopTimer();
    fetching = false;
    missed = false;
    skipped = false;
    counted = false;
    recent.clear();
    pending.value = [];
    count.value = 0;
    rows.value = [];
    page.value = 0;
    lastPage.value = 0;
    loading.value = false;
    failed.value = false;
    unreadOnly.value = false;
}

export function useNotifications() {
    return {
        unreadCount,
        items,
        loading: computed(() => loading.value),
        failed: computed(() => failed.value),
        unreadOnly: computed(() => unreadOnly.value),
        hasMore: computed(() => page.value > 0 && page.value < lastPage.value),
        loaded: computed(() => page.value > 0),
        load: () => load(1),
        loadMore: () => load(page.value + 1),
        markRead,
        markAllRead,
        receive,
        setUnreadOnly,
    };
}
