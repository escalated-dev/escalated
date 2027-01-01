// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import TwoFactorSetup from '../../src/components/TwoFactorSetup.vue';

/** A server has no window or document. */
describe('server rendering', () => {
    it('renders the two-factor setup with its key', async () => {
        const qrUri = 'otpauth://totp/Desk:ada?secret=JBSWY3DPEHPK3PXQ&issuer=Desk';
        const html = await renderToString(createSSRApp({ render: () => h(TwoFactorSetup, { qrUri }) }));
        expect(html).toContain('JBSWY3DPEHPK3PXQ</code>');
    });
});
