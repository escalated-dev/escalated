import { describe, it, expect, vi, beforeEach } from 'vitest';
import { computed, defineComponent, h, nextTick } from 'vue';
import { mount } from '@vue/test-utils';

let page;

vi.mock('@inertiajs/vue3', () => ({ usePage: () => page }));

import { setFrameThemeMode, usePanelDark } from '../../src/composables/usePanelDark';

// A page reads the value before its layout exists, so nothing is provided here.
function readOn(url, { mode, escalated = {}, provide = {} } = {}) {
    page = { url, props: { escalated } };
    let dark;
    mount(
        defineComponent({
            setup() {
                dark = usePanelDark();
                return () => h('div');
            },
        }),
        { global: { provide: { ...(mode ? { 'escalated-panel': { mode } } : {}), ...provide } } },
    );
    return dark;
}

describe('usePanelDark', () => {
    beforeEach(() => setFrameThemeMode(null));

    it('is dark on agent and admin pages unless the panel is light', () => {
        expect(readOn('/support/agent').value).toBe(true);
        expect(readOn('/support/admin/api-tokens', { mode: 'dark' }).value).toBe(true);
        expect(readOn('/support/agent', { mode: 'light' }).value).toBe(false);
        expect(readOn('/support/admin/api-tokens', { mode: 'light' }).value).toBe(false);
    });

    it('is light on customer pages', () => {
        expect(readOn('/support/tickets', { mode: 'dark' }).value).toBe(false);
    });

    it('counts an embedded admin page as a panel page whatever its address is', () => {
        expect(readOn('/backoffice/help', { escalated: { embed: { enabled: true } } }).value).toBe(true);
    });

    it('follows the theme a framing page asks for, also on pages opened later', async () => {
        const first = readOn('/support/admin/tickets', { mode: 'dark' });
        setFrameThemeMode('light');
        await nextTick();
        expect(first.value).toBe(false);
        expect(readOn('/support/admin/tags', { mode: 'dark' }).value).toBe(false);
    });

    it('uses a value that an ancestor provides', () => {
        const dark = readOn('/support/agent', { mode: 'light', provide: { 'esc-dark': computed(() => true) } });
        expect(dark.value).toBe(true);
    });
});
