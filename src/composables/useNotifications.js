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
const rows = ref([]);
const page = ref(0);
const lastPage = ref(0);
const loading = ref(false);
const failed = ref(false);
const unreadOnly = ref(false);
let request = 0;
let generation = 0;
// The popover may never have been opened, so the rows alone cannot deduplicate broadcasts.
const recentIds = new Set();

// Read state goes by notification id, as a reload replaces the rows. A request
// that is still open is laid over the last settled state, so one that fails
// only has to be taken away again.
const settledCount = ref(0);
const readIds = ref(new Set());
const openReads = ref(new Set());
/** The open mark-all requests, oldest first: `{ arrivals }`, the ids broadcast since each began. */
const openBulks = ref([]);
let lastBulk = null;

// A count from the backend holds only if no read or broadcast came between
// asking for it and getting it. Otherwise one fresh count is fetched once
// every request has settled.
let changes = 0;
let openWrites = 0;
let stale = false;

const newestBulk = computed(() => openBulks.value[openBulks.value.length - 1]);

function isRead(row) {
    const { id } = row;
    if (row.read_at || readIds.value.has(id) || openReads.value.has(id)) return true;
    return !!newestBulk.value && !newestBulk.value.arrivals.has(id);
}

const items = computed(() =>
    rows.value.map((row) => (!row.read_at && isRead(row) ? { ...row, read_at: new Date().toISOString() } : row)),
);

const unreadCount = computed(() => {
    if (!newestBulk.value) return Math.max(0, settledCount.value - openReads.value.size);
    return [...newestBulk.value.arrivals].filter((id) => !openReads.value.has(id)).length;
});

function takeCount(value, since) {
    if (typeof value !== 'number' || value < 0) return;
    if (!openWrites && changes === since) settledCount.value = value;
    else stale = true;
}

async function refreshCount() {
    if (!stale || openWrites) return;
    const url = notificationRoutes().index;
    if (!url) return;
    stale = false;
    const mine = generation;
    const since = changes;
    try {
        const data = await requestJson(url);
        if (mine !== generation) return;
        takeCount(data?.unread_count, since);
        refreshCount();
    } catch {
        // The count kept here stands until the next answer.
    }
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
    takeCount(shared?.unread_count, changes);
}

async function load(next = 1) {
    const url = notificationRoutes().index;
    if (!url) return;
    const mine = ++request;
    const since = changes;
    const bulk = lastBulk;
    loading.value = true;
    failed.value = false;
    try {
        const data = await requestJson(url, {
            params: { page: next, unread: unreadOnly.value ? 1 : undefined },
        });
        if (mine !== request) return;
        const combined = next === 1 ? [] : [...rows.value];
        const seen = new Set(combined.map((row) => row.id));
        for (const row of Array.isArray(data?.data) ? data.data : []) {
            if (row?.id == null || seen.has(row.id)) continue;
            seen.add(row.id);
            // Everything was marked read after this page was asked for.
            if (lastBulk !== bulk && !lastBulk.arrivals.has(row.id)) readIds.value.add(row.id);
            combined.push(row);
        }
        rows.value = combined;
        dropRead();
        page.value = data?.meta?.current_page ?? next;
        lastPage.value = data?.meta?.last_page ?? next;
        takeCount(data?.unread_count, since);
        refreshCount();
    } catch {
        if (mine === request) failed.value = true;
    } finally {
        if (mine === request) loading.value = false;
    }
}

/** The unread view drops a row once the backend has marked it read. */
function dropRead() {
    if (unreadOnly.value) rows.value = rows.value.filter((row) => !row.read_at && !readIds.value.has(row.id));
}

/** Post a read; `settle(ok)` moves it from open to settled. Resolves with whether it worked. */
async function post(url, settle) {
    const mine = generation;
    const since = ++changes;
    openWrites++;
    let data;
    let ok = true;
    try {
        data = await requestJson(url, { method: 'POST', body: {} });
    } catch {
        ok = false;
    }
    if (mine !== generation) return false;
    openWrites--;
    settle(ok);
    dropRead();
    if (ok) takeCount(data?.unread_count, since);
    changes++;
    refreshCount();
    return ok;
}

async function markRead(item) {
    if (!item || isRead(item)) return;
    const { id } = item;
    const url = notificationRoutes().read(id);
    if (!url) return;
    openReads.value.add(id);
    return post(url, (ok) => {
        const counted = openReads.value.delete(id);
        if (!ok) return;
        readIds.value.add(id);
        if (counted) settledCount.value = Math.max(0, settledCount.value - 1);
        for (const bulk of openBulks.value) bulk.arrivals.delete(id);
    });
}

async function markAllRead() {
    const url = notificationRoutes().readAll;
    if (!url) return false;
    openBulks.value.push({ arrivals: new Set() });
    const bulk = newestBulk.value;
    return post(url, (ok) => {
        if (!ok) {
            openBulks.value = openBulks.value.filter((open) => open !== bulk);
            return;
        }
        // This one covers every older mark-all, so those are settled with it.
        const index = openBulks.value.indexOf(bulk);
        if (index < 0) return;
        openBulks.value = openBulks.value.slice(index + 1);
        lastBulk = bulk;
        settledCount.value = bulk.arrivals.size;
        for (const { id } of rows.value) if (!bulk.arrivals.has(id)) readIds.value.add(id);
        for (const id of [...openReads.value]) if (!bulk.arrivals.has(id)) openReads.value.delete(id);
    });
}

/** A notification broadcast on the agent's channel. */
function receive(item) {
    if (!item || item.id == null || recentIds.has(item.id)) return;
    recentIds.add(item.id);
    if (recentIds.size > 200) recentIds.delete(recentIds.values().next().value);
    if (rows.value.some((row) => row.id === item.id)) return;
    if (page.value > 0 && (!unreadOnly.value || !item.read_at)) rows.value = [item, ...rows.value];
    if (item.read_at) return;
    changes++;
    settledCount.value++;
    for (const bulk of openBulks.value) bulk.arrivals.add(item.id);
}

function setUnreadOnly(value) {
    unreadOnly.value = !!value;
    rows.value = [];
    page.value = 0;
    lastPage.value = 0;
    return load(1);
}

export function resetNotifications() {
    generation++;
    recentIds.clear();
    settledCount.value = 0;
    readIds.value = new Set();
    openReads.value = new Set();
    openBulks.value = [];
    lastBulk = null;
    changes = 0;
    openWrites = 0;
    stale = false;
    rows.value = [];
    page.value = 0;
    lastPage.value = 0;
    loading.value = false;
    failed.value = false;
    unreadOnly.value = false;
    request++;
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
