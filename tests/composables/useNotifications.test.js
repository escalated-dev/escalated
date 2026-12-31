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
