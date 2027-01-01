// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import TwoFactorSetup from '../../src/components/TwoFactorSetup.vue';
import { useAgentToasts } from '../../src/composables/useAgentToasts';
import { useFlashToasts } from '../../src/composables/useFlashToasts';

vi.mock('@inertiajs/vue3', () => ({ usePage: () => ({ props: { flash: { error: 'Only for Ada.' } } }) }));

/** A server has no window or document. */
describe('server rendering', () => {
    it('renders the two-factor setup with its key', async () => {
        const qrUri = 'otpauth://totp/Desk:ada?secret=JBSWY3DPEHPK3PXQ&issuer=Desk';
        const html = await renderToString(createSSRApp({ render: () => h(TwoFactorSetup, { qrUri }) }));
        expect(html).toContain('JBSWY3DPEHPK3PXQ</code>');
    });

    // The toast queue outlives a request there, so the next visitor would see it.
    it('keeps backend messages out of the shared toast queue', async () => {
        const page = { setup: () => (useFlashToasts(), () => h('main')) };
        await renderToString(createSSRApp(page));
        expect(useAgentToasts().toasts.value).toEqual([]);
    });
});
