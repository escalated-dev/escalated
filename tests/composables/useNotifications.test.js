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
