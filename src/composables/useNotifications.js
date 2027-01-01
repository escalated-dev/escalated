import { computed, ref } from 'vue';
import { requestJson, routeOr } from '../utils/agentApi';

/**
 * The agent's in-app notifications (ADR 2026-11-05-agent-panel-data).
 *
 * Available when the backend shares `escalated.notifications` and has the
 * route `escalated.agent.notifications.index`; otherwise the bell is not
 * shown. The unread count starts from the shared prop and follows every
 * answer from the backend. Items load when the popover opens, newest first,
 * a page at a time.
 */
const unreadCount = ref(0);
const items = ref([]);
const page = ref(0);
const lastPage = ref(0);
const loading = ref(false);
const failed = ref(false);
const unreadOnly = ref(false);
let request = 0;
let generation = 0;
// The popover may never have been opened, so items alone cannot deduplicate broadcasts.
const recentIds = new Set();
// An older acknowledgement must not overwrite a newer read or broadcast.
let countRevision = 0;
let lastBulkSuccess = 0;
const pendingBulkReads = new Set();
// Reads that overlap can be handled and answered in any order, so neither count is the latest.
let pendingReads = 0;

function setCount(value) {
    if (typeof value === 'number' && value >= 0) unreadCount.value = value;
}

export function notificationRoutes() {
    return {
        index: routeOr('escalated.agent.notifications.index'),
        readAll: routeOr('escalated.agent.notifications.read-all'),
        read: (id) => routeOr('escalated.agent.notifications.read', id),
    };
}

/** Take the count the backend shares on each page. */
export function syncNotificationCount(shared) {
    if (shared && typeof shared === 'object') setCount(shared.unread_count);
}

async function load(next = 1) {
    const url = notificationRoutes().index;
    if (!url) return;
    const mine = ++request;
    loading.value = true;
    failed.value = false;
    try {
        const data = await requestJson(url, {
            params: { page: next, unread: unreadOnly.value ? 1 : undefined },
        });
        if (mine !== request) return;
        const rows = Array.isArray(data?.data) ? data.data : [];
        const combined = next === 1 ? [] : [...items.value];
        const seen = new Set(combined.map((row) => row.id));
        for (const row of rows) {
            if (row?.id == null || seen.has(row.id)) continue;
            seen.add(row.id);
            combined.push(row);
        }
        items.value = combined;
        page.value = data?.meta?.current_page ?? next;
        lastPage.value = data?.meta?.last_page ?? next;
        setCount(data?.unread_count);
    } catch {
        if (mine === request) failed.value = true;
    } finally {
        if (mine === request) loading.value = false;
    }
}

function rollbackRead(revision, changed, count, arrivals) {
    if (revision < lastBulkSuccess) return;
    // A later mark-all covers these items too. Restore them only if it also fails.
    for (const pending of pendingBulkReads) {
        if (pending.revision > revision) {
            pending.changed.push(...changed);
            pending.count += count;
            return;
        }
    }
    countRevision++;
    for (const item of changed) item.read_at = null;
    // During a bulk read a new arrival can itself be read before the request finishes.
    const remaining = arrivals ? arrivals.filter((item) => !item.read_at).length : unreadCount.value;
    setCount(Math.max(unreadCount.value, count + remaining));
}

async function markRead(item) {
    if (!item || item.read_at) return;
    const url = notificationRoutes().read(item.id);
    if (!url) return;
    const mine = generation;
    const revision = ++countRevision;
    const readAt = new Date().toISOString();
    item.read_at = readAt;
    setCount(Math.max(0, unreadCount.value - 1));
    const alone = !pendingReads++;
    try {
        const data = await requestJson(url, { method: 'POST', body: {} });
        if (mine !== generation) return false;
        pendingReads--;
        // During a bulk read the server may still include the old unread items.
        if (alone && revision === countRevision && !pendingBulkReads.size) setCount(data?.unread_count);
        if (unreadOnly.value) items.value = items.value.filter((i) => i.id !== item.id);
    } catch {
        if (mine !== generation) return;
        pendingReads--;
        rollbackRead(revision, [item], 1);
    }
}

async function markAllRead() {
    const url = notificationRoutes().readAll;
    if (!url) return false;
    const mine = generation;
    const revision = ++countRevision;
    const marked = new Set(items.value.map((item) => item.id));
    const changed = items.value.filter((item) => !item.read_at);
    const pending = { revision, changed, count: unreadCount.value, arrivals: [] };
    pendingBulkReads.add(pending);
    const now = new Date().toISOString();
    for (const item of changed) item.read_at = now;
    setCount(0);
    try {
        const data = await requestJson(url, { method: 'POST', body: {} });
        if (mine !== generation) return false;
        lastBulkSuccess = Math.max(lastBulkSuccess, revision);
        if (revision === countRevision) setCount(data?.unread_count);
        if (unreadOnly.value) {
            items.value = items.value.filter((item) => !marked.has(item.id));
            setCount(Math.max(unreadCount.value, items.value.filter((item) => !item.read_at).length));
        }
        return true;
    } catch {
        if (mine === generation) rollbackRead(revision, changed, pending.count, pending.arrivals);
        return false;
    } finally {
        pendingBulkReads.delete(pending);
    }
}

/** A notification broadcast on the agent's channel. */
function receive(item) {
    if (!item || item.id == null || recentIds.has(item.id)) return;
    recentIds.add(item.id);
    if (recentIds.size > 200) recentIds.delete(recentIds.values().next().value);
    if (!items.value.some((i) => i.id === item.id)) {
        if (page.value > 0 && (!unreadOnly.value || !item.read_at)) items.value = [item, ...items.value];
        if (!item.read_at) {
            countRevision++;
            for (const pending of pendingBulkReads) pending.arrivals.push(item);
            setCount(unreadCount.value + 1);
        }
    }
}

function setUnreadOnly(value) {
    unreadOnly.value = !!value;
    items.value = [];
    page.value = 0;
    lastPage.value = 0;
    return load(1);
}

export function resetNotifications() {
    generation++;
    recentIds.clear();
    pendingBulkReads.clear();
    pendingReads = 0;
    countRevision = 0;
    lastBulkSuccess = 0;
    unreadCount.value = 0;
    items.value = [];
    page.value = 0;
    lastPage.value = 0;
    loading.value = false;
    failed.value = false;
    unreadOnly.value = false;
    request++;
}

export function useNotifications() {
    return {
        unreadCount: computed(() => unreadCount.value),
        items: computed(() => items.value),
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
