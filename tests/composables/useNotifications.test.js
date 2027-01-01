import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetNotifications, syncNotificationCount, useNotifications } from '../../src/composables/useNotifications';

const feed = useNotifications();
const result = (data) => ({ ok: true, json: async () => data });
const count = (unread_count) => syncNotificationCount({ unread_count });
function pending() {
    let resolve;
    fetch.mockImplementationOnce(
        () =>
            new Promise((done) => {
                resolve = done;
            }),
    );
    return (response) => resolve(response);
}

beforeEach(() => {
    resetNotifications();
    window.route = () => '/notifications';
    vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
    vi.unstubAllGlobals();
    delete window.route;
    resetNotifications();
});

describe('notification feed', () => {
    it.each([true, false])('waits for a second mark-all before restoring older items (ok=%s)', async (ok) => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 'old' }], unread_count: 1 }));
        await feed.load();
        const finishFirst = pending();
        const first = feed.markAllRead();
        feed.receive({ id: 'new' });
        const finishSecond = pending();
        const second = feed.markAllRead();
        finishFirst({ ok: false, status: 503 });
        await first;
        expect(feed.unreadCount.value).toBe(0);
        finishSecond(ok ? result({ unread_count: 0 }) : { ok: false, status: 503 });
        await second;
        expect(feed.items.value.filter((item) => !item.read_at)).toHaveLength(ok ? 0 : 2);
        expect(feed.unreadCount.value).toBe(ok ? 0 : 2);
    });

    it('does not roll back a later successful mark-all when the first request fails', async () => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 'old' }], unread_count: 1 }));
        await feed.load();
        const finish = pending();
        const first = feed.markAllRead();
        feed.receive({ id: 'new' });
        fetch.mockResolvedValueOnce(result({ unread_count: 0 }));
        await feed.markAllRead();
        finish({ ok: false, status: 503 });
        await first;
        expect(feed.items.value.every((item) => item.read_at)).toBe(true);
        expect(feed.unreadCount.value).toBe(0);
    });

    it.each([true, false])('does not count a broadcast already read during mark-all (ok=%s)', async (ok) => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 'old' }], unread_count: 1 }));
        await feed.setUnreadOnly(true);
        const finish = pending();
        const request = feed.markAllRead();
        feed.receive({ id: 'first' });
        feed.receive({ id: 'second' });
        fetch.mockResolvedValueOnce(result({ unread_count: ok ? 1 : 2 }));
        await feed.markRead(feed.items.value[0]);
        finish(ok ? result({ unread_count: 0 }) : { ok: false, status: 503 });
        await request;
        expect(feed.items.value.map((item) => item.id)).toEqual(ok ? ['first'] : ['first', 'old']);
        expect(feed.unreadCount.value).toBe(ok ? 1 : 2);
    });

    it('does not let a late mark-all result resurrect a newer read broadcast', async () => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 'old' }], unread_count: 1 }));
        await feed.load();
        const finish = pending();
        const request = feed.markAllRead();
        feed.receive({ id: 'new' });
        fetch.mockResolvedValueOnce(result({ unread_count: 0 }));
        await feed.markRead(feed.items.value[0]);
        finish(result({ unread_count: 1 }));
        await request;
        expect(feed.items.value.every((item) => item.read_at)).toBe(true);
        expect(feed.unreadCount.value).toBe(0);
    });

    it.each([
        [1, 0],
        [0, 1],
    ])('counts two quick reads once each when the answers cross (%s, %s)', async (first, second) => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 1 }, { id: 2 }, { id: 3 }], unread_count: 3 }));
        await feed.load();
        const finish = [pending(), null];
        const a = feed.markRead(feed.items.value[0]);
        finish[1] = pending();
        const b = feed.markRead(feed.items.value[1]);
        // The server handled the second request before the first.
        const answers = [result({ unread_count: 1 }), result({ unread_count: 2 })];
        finish[first](answers[first]);
        await [a, b][first];
        finish[second](answers[second]);
        await [a, b][second];
        expect(feed.unreadCount.value).toBe(1);

        // A later read on its own follows the server again.
        fetch.mockResolvedValueOnce(result({ unread_count: 4 }));
        await feed.markRead(feed.items.value[2]);
        expect(feed.unreadCount.value).toBe(4);
    });

    it('does not lose a live alert when an earlier single read completes', async () => {
        count(1);
        const finish = pending();
        const request = feed.markRead({ id: 'old' });
        feed.receive({ id: 'new' });
        finish(result({ unread_count: 0 }));
        await request;
        expect(feed.unreadCount.value).toBe(1);
    });

    it.each([true, false])('retains newer broadcasts during mark-all (ok=%s)', async (ok) => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 'old' }], unread_count: 1 }));
        await feed.setUnreadOnly(true);
        const finish = pending();
        const request = feed.markAllRead();
        feed.receive({ id: 'new' });
        finish(ok ? result({ unread_count: 0 }) : { ok: false, status: 503 });
        await request;
        expect(feed.items.value.map((i) => i.id)).toEqual(ok ? ['new'] : ['new', 'old']);
        expect(feed.unreadCount.value).toBe(ok ? 1 : 2);
    });

    it('keeps one entry in server order across overlapping pages', async () => {
        fetch.mockResolvedValueOnce(result({ data: [{ id: 1 }, { id: 1 }, { id: 2 }], meta: { last_page: 2 } }));
        await feed.load();
        fetch.mockResolvedValueOnce(result({ data: [{ id: 2 }, null, { id: 3 }, { id: 3 }] }));
        await feed.loadMore();
        expect(feed.items.value.map((i) => i.id)).toEqual([1, 2, 3]);
    });

    it('keeps already-read broadcasts out of the unread view', async () => {
        fetch.mockResolvedValueOnce(result({ data: [], unread_count: 0 }));
        await feed.setUnreadOnly(true);
        feed.receive({ id: 'read', read_at: '2026-12-31' });
        feed.receive({ id: 'unread' });
        expect(feed.items.value.map((i) => i.id)).toEqual(['unread']);
        expect(feed.unreadCount.value).toBe(1);
    });

    it('counts a replayed notification only once before the feed is opened', () => {
        feed.receive({ id: 'a' });
        feed.receive({ id: 'a' });
        expect(feed.unreadCount.value).toBe(1);
        resetNotifications();
        feed.receive({ id: 'a' });
        expect(feed.unreadCount.value).toBe(1);
    });

    it.each([
        [true, true],
        [false, true],
        [true, false],
        [false, false],
    ])('ignores late read responses after reset (all=%s ok=%s)', async (all, ok) => {
        count(4);
        const finish = pending();
        const request = all ? feed.markAllRead() : feed.markRead({ id: 1 });
        resetNotifications();
        count(10);
        finish(ok ? result({ unread_count: 0 }) : { ok: false, status: 503 });
        await request;
        expect(feed.unreadCount.value).toBe(10);
    });
});
