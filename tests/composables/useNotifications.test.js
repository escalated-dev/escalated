import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { resetNotifications, syncNotificationCount, useNotifications } from '../../src/composables/useNotifications';

const feed = useNotifications();
const PER_PAGE = 3;

/**
 * A backend with its own notifications. A request waits in `calls` until the
 * test lets the backend handle it (`run`) and its answer arrive (`reply`), so
 * both can happen in any order.
 */
let server;
let calls;
const unread = () => server.filter((item) => !item.read_at);
const add = (...ids) => ids.forEach((id) => server.unshift({ id, read_at: null }));
const copy = (items) => items.map((item) => ({ ...item }));

function handle(url, method) {
    const { pathname, searchParams } = new URL(url, 'http://host');
    if (method === 'POST') {
        const id = pathname.split('/')[2];
        for (const item of server) if (id === 'all' || String(item.id) === id) item.read_at ||= 'read';
        return { unread_count: unread().length };
    }
    const list = searchParams.get('unread') ? unread() : server;
    const page = Number(searchParams.get('page'));
    return {
        data: copy(list.slice((page - 1) * PER_PAGE, page * PER_PAGE)),
        meta: { current_page: page, last_page: Math.max(1, Math.ceil(list.length / PER_PAGE)) },
        unread_count: unread().length,
    };
}

function request(url, { method }) {
    return new Promise((resolve, reject) => {
        let answer;
        const call = {
            url,
            method,
            run: () => (answer ??= handle(url, method)),
            async reply() {
                const data = call.run();
                calls.splice(calls.indexOf(call), 1);
                resolve({ ok: true, json: async () => data });
                await flushPromises();
            },
            async fail() {
                calls.splice(calls.indexOf(call), 1);
                reject(new Error('offline'));
                await flushPromises();
            },
        };
        calls.push(call);
    });
}

/** Answer everything, and let the pause before a further refresh pass. */
async function settle() {
    for (let round = 0; calls.length || vi.getTimerCount(); round++) {
        if (round > 20) throw new Error('The feed keeps asking');
        while (calls.length) await calls[0].reply();
        await vi.runOnlyPendingTimersAsync();
    }
}

const ids = (items) => items.map((item) => item.id);
const shownUnread = () => ids(feed.items.value.filter((item) => !item.read_at));
const gets = () => fetch.mock.calls.filter(([, { method }]) => method === 'GET').length;

async function open() {
    feed.load();
    await calls[0].reply();
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    resetNotifications();
    server = [];
    calls = [];
    window.route = (name, id) => (name.endsWith('index') ? '/feed' : `/read/${id ?? 'all'}`);
    vi.stubGlobal('fetch', vi.fn(request));
});
afterEach(() => {
    resetNotifications();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.route;
});

describe('notification feed', () => {
    it('shows a read at once and takes the fresh feed when it is answered', async () => {
        add(1, 2);
        await open();
        feed.markRead(feed.items.value[0]);
        expect(shownUnread()).toEqual([1]);
        expect(feed.unreadCount.value).toBe(1);
        add(3);
        await settle();
        expect(ids(feed.items.value)).toEqual([3, 2, 1]);
        expect(shownUnread()).toEqual([3, 1]);
        expect(feed.unreadCount.value).toBe(2);
        expect(gets()).toBe(2);
    });

    it.each([false, true])('takes back a read that fails (mark all=%s)', async (all) => {
        add(1, 2);
        await open();
        if (all) feed.markAllRead();
        else feed.markRead(feed.items.value[0]);
        expect(feed.unreadCount.value).toBe(all ? 0 : 1);
        await calls[0].fail();
        // Also when the fresh feed cannot be had.
        await calls[0].fail();
        expect(shownUnread()).toEqual([2, 1]);
        expect(feed.unreadCount.value).toBe(2);
        expect(feed.failed.value).toBe(false);
    });

    it('keeps an answered read when the fresh feed cannot be had', async () => {
        add(1, 2);
        await open();
        feed.markRead(feed.items.value[0]);
        await calls[0].reply();
        await calls[0].fail();
        expect(shownUnread()).toEqual([1]);
        expect(feed.unreadCount.value).toBe(1);
    });

    it.each([
        [0, 1],
        [1, 0],
    ])('asks once after overlapping reads, in whatever order they are answered (%s, %s)', async (first, second) => {
        add(1, 2);
        await open();
        feed.items.value.forEach((item) => feed.markRead(item));
        const reads = [...calls];
        reads[1].run();
        // A page that was rendered before either read.
        syncNotificationCount({ unread_count: 2 });
        expect(feed.unreadCount.value).toBe(0);
        await reads[first].reply();
        expect(gets()).toBe(1);
        await reads[second].reply();
        expect(gets()).toBe(2);
        await settle();
        expect(shownUnread()).toEqual([]);
        expect(feed.unreadCount.value).toBe(0);
    });

    it('takes confirmed reads out of the unread view when the fresh feed cannot be had', async () => {
        add(1, 2);
        feed.setUnreadOnly(true);
        await calls[0].reply();
        feed.markAllRead();
        calls[0].run();
        add(3);
        feed.receive({ id: 3, read_at: null });
        await calls[0].reply();
        await calls[0].fail();
        expect(ids(feed.items.value)).toEqual([3]);
    });

    it('does not subtract a read twice when the backend has already counted it', async () => {
        add(1, 2, 3);
        await open();
        feed.markRead(feed.items.value[0]);
        feed.markRead(feed.items.value[1]);
        calls.forEach((call) => call.run());
        await calls[1].reply();
        expect(feed.unreadCount.value).toBe(1);
        await settle();
        expect(feed.unreadCount.value).toBe(1);
    });

    it('leaves no refresh waiting after a read, a load or a reset', async () => {
        add(1, 2);
        await open();
        const waiting = () => {
            syncNotificationCount({ unread_count: 7 });
            syncNotificationCount({ unread_count: 2 });
            expect(vi.getTimerCount()).toBe(1);
        };
        feed.markRead(feed.items.value[0]);
        waiting();
        await calls[0].reply();
        expect(vi.getTimerCount()).toBe(0);
        await calls[0].reply();
        waiting();
        feed.load();
        expect(vi.getTimerCount()).toBe(0);
        await calls[0].reply();
        // A broadcast only moves a refresh that is waiting; it does not start one.
        feed.receive({ id: 9, read_at: null });
        expect(vi.getTimerCount()).toBe(0);
        waiting();
        resetNotifications();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('clears an earlier failure once a refresh succeeds', async () => {
        feed.load();
        feed.markAllRead();
        await calls[0].fail();
        expect(feed.failed.value).toBe(true);
        await settle();
        expect(feed.failed.value).toBe(false);
        expect(feed.loaded.value).toBe(true);
    });

    it('shows a notification created between mark-all and its answer', async () => {
        add(1);
        await open();
        feed.markAllRead();
        calls[0].run();
        add(2);
        feed.setUnreadOnly(true);
        await calls[1].reply();
        await calls[0].reply();
        await settle();
        expect(shownUnread()).toEqual([2]);
        expect(feed.unreadCount.value).toBe(1);
    });

    it('drops a broadcast that the backend included in mark-all', async () => {
        add(1);
        feed.setUnreadOnly(true);
        await calls[0].reply();
        feed.markAllRead();
        add(2);
        feed.receive({ id: 2, read_at: null });
        expect(shownUnread()).toEqual([2]);
        expect(feed.unreadCount.value).toBe(1);
        await settle();
        expect(feed.items.value).toEqual([]);
        expect(feed.unreadCount.value).toBe(0);
    });

    it('clears older unread pages that load while everything is marked read', async () => {
        add(1, 2, 3, 4);
        feed.setUnreadOnly(true);
        await calls[0].reply();
        feed.loadMore();
        calls[0].run();
        feed.markAllRead();
        await calls[0].reply();
        await settle();
        expect(feed.items.value).toEqual([]);
        expect(feed.unreadCount.value).toBe(0);
    });

    it('skips one refresh that is older than a confirmed read, then takes the next', async () => {
        add(1, 2, 3);
        await open();
        const overtake = async () => {
            const [refresh] = calls;
            refresh.run();
            feed.markRead(feed.items.value.find((item) => !item.read_at));
            await calls[1].reply();
            await refresh.reply();
        };
        feed.markRead(feed.items.value[0]);
        await calls[0].reply();
        await overtake();
        expect(shownUnread()).toEqual([1]);
        expect(feed.unreadCount.value).toBe(1);

        // Only once in a row, so that a busy feed is still brought up to date.
        add(4);
        await vi.runOnlyPendingTimersAsync();
        await overtake();
        expect(ids(feed.items.value)).toContain(4);
        await settle();
        expect(shownUnread()).toEqual([4]);
        expect(feed.unreadCount.value).toBe(1);
    });

    it('ignores a refresh that a newer load has overtaken', async () => {
        add(1);
        await open();
        feed.markRead(feed.items.value[0]);
        await calls[0].reply();
        const [older] = calls;
        older.run();
        add(2);
        feed.load();
        await calls[1].reply();
        await older.reply();
        expect(shownUnread()).toEqual([2]);
        expect(feed.unreadCount.value).toBe(1);
    });

    it('still refreshes when an older page interrupts the refresh', async () => {
        add(1, 2, 3, 4);
        await open();
        feed.markRead(feed.items.value[0]);
        await calls[0].reply();
        add(5);
        feed.loadMore();
        await settle();
        expect(ids(feed.items.value)).toEqual([5, 4, 3]);
        expect(shownUnread()).toEqual([5, 3]);
    });

    it('brings back a broadcast that an answer on its way did not have', async () => {
        add(1);
        feed.load();
        calls[0].run();
        add(2);
        feed.receive({ id: 2, read_at: null });
        await settle();
        expect(shownUnread()).toEqual([2, 1]);
        expect(feed.unreadCount.value).toBe(2);
    });

    it('waits for a pause in the broadcasts and never has two refreshes open', async () => {
        add(0);
        feed.load();
        for (let id = 1; id <= 10; id++) {
            add(id);
            feed.receive({ id, read_at: null });
            expect(calls.length).toBeLessThanOrEqual(1);
            if (calls.length) await calls[0].reply();
            await vi.advanceTimersByTimeAsync(600);
        }
        expect(gets()).toBe(1);
        await settle();
        expect(gets()).toBe(2);
        expect(feed.unreadCount.value).toBe(11);
    });

    it('checks a page count that disagrees with the count kept here', async () => {
        syncNotificationCount({ unread_count: 0 });
        syncNotificationCount({ unread_count: 1 });
        expect(vi.getTimerCount()).toBe(0);
        add(1);
        await open();
        feed.markRead(feed.items.value[0]);
        await settle();
        // Rendered before the read, and arriving after it.
        syncNotificationCount({ unread_count: 1 });
        await settle();
        expect(feed.unreadCount.value).toBe(0);
    });

    it('keeps one entry in server order across overlapping pages', async () => {
        add(1, 2, 3, 4);
        await open();
        add(5);
        feed.loadMore();
        await settle();
        expect(ids(feed.items.value)).toEqual([4, 3, 2, 1]);
    });

    it('keeps already-read broadcasts out of the unread view', async () => {
        feed.setUnreadOnly(true);
        await calls[0].reply();
        feed.receive({ id: 'read', read_at: '2026-12-31' });
        feed.receive({ id: 'unread' });
        expect(ids(feed.items.value)).toEqual(['unread']);
        expect(feed.unreadCount.value).toBe(1);
    });

    it('counts a replayed notification only once after it moved off the first page', async () => {
        await open();
        for (const id of [1, 2, 3, 4]) {
            add(id);
            feed.receive({ id, read_at: null });
        }
        feed.markRead(feed.items.value[0]);
        await settle();
        expect(ids(feed.items.value)).toEqual([4, 3, 2]);
        feed.receive({ id: 1, read_at: null });
        expect(ids(feed.items.value)).toEqual([4, 3, 2]);
        expect(feed.unreadCount.value).toBe(3);
    });

    it('counts a broadcast only once that came after its row and then moved off the page', async () => {
        add(1, 2, 3);
        await open();
        feed.receive({ id: 1, read_at: null });
        add(4);
        feed.markRead(feed.items.value[0]);
        await settle();
        expect(ids(feed.items.value)).toEqual([4, 3, 2]);
        feed.receive({ id: 1, read_at: null });
        expect(ids(feed.items.value)).toEqual([4, 3, 2]);
        expect(feed.unreadCount.value).toBe(3);
    });

    it('posts one read for a notification that is clicked twice', async () => {
        add(1, 2);
        await open();
        const item = feed.items.value[0];
        feed.markRead(item);
        feed.markRead(item);
        expect(calls).toHaveLength(1);
        expect(feed.unreadCount.value).toBe(1);
    });

    it('counts a replayed notification only once before the feed is opened', () => {
        feed.receive({ id: 'a' });
        feed.receive({ id: 'a' });
        expect(feed.unreadCount.value).toBe(1);
        expect(feed.items.value).toEqual([]);
    });

    it.each([
        [true, true],
        [false, true],
        [true, false],
        [false, false],
    ])('ignores late read responses after reset (all=%s ok=%s)', async (all, ok) => {
        if (all) feed.markAllRead();
        else feed.markRead({ id: 1 });
        resetNotifications();
        syncNotificationCount({ unread_count: 10 });
        await (ok ? calls[0].reply() : calls[0].fail());
        expect(feed.unreadCount.value).toBe(10);
        expect(calls).toHaveLength(0);
    });

    it('ends up with what the backend has, whatever the order of events', async () => {
        for (let seed = 1; seed <= 300; seed++) {
            let state = seed;
            const pick = (n) => (state = (state * 48271) % 2147483647) % n;
            resetNotifications();
            calls = [];
            server = [];
            add('a', 'b', 'c', 'd');
            const delayed = [];
            await open();
            for (let step = 0; step < 14; step++) {
                const call = calls[pick(calls.length || 1)];
                const event = pick(10);
                if (event === 0) feed.markAllRead();
                else if (event <= 2) feed.markRead(feed.items.value[pick(feed.items.value.length || 1)]);
                else if (event === 3) feed.load();
                else if (event === 4) feed.setUnreadOnly(!feed.unreadOnly.value);
                else if (event === 5) feed.loadMore();
                else if (event === 6) {
                    add(`${seed}-${step}`);
                    delayed.push({ ...server[0] });
                } else if (event === 7 && delayed.length) feed.receive(delayed.shift());
                else if (event === 8) call?.run();
                else if (call) await (call.method === 'GET' || pick(4) ? call.reply() : call.fail());
            }
            delayed.forEach((item) => feed.receive(item));
            await settle();
            const shown = shownUnread();
            const missing = (feed.unreadOnly.value ? unread() : server)
                .slice(0, PER_PAGE)
                .filter((item) => !item.read_at && !shown.includes(item.id));
            expect(missing, `seed ${seed}`).toEqual([]);
            // Only a broadcast that arrives after its read may show until the next answer.
            const late = shown.filter((id) => !ids(unread()).includes(id));
            expect(feed.unreadCount.value - late.length, `seed ${seed}`).toBe(unread().length);

            feed.load();
            await settle();
            expect(shownUnread(), `seed ${seed}`).toEqual(
                ids(
                    server.slice(0, feed.unreadOnly.value ? undefined : PER_PAGE).filter((item) => !item.read_at),
                ).slice(0, PER_PAGE),
            );
            expect(feed.unreadCount.value, `seed ${seed}`).toBe(unread().length);
        }
    });
});
