import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import TwoFactorSetup from '../../src/components/TwoFactorSetup.vue';

let wrapper;
afterEach(() => wrapper?.unmount());

const uri = 'otpauth://totp/Acme%20Support:agent%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Acme%20Support';
const setup = (qrUri) => (wrapper = mount(TwoFactorSetup, { props: { qrUri } }));

describe('two-factor setup', () => {
    it('draws the setup URI as a QR code in the page', () => {
        setup(uri);
        const code = wrapper.get('svg[role="img"]');
        expect(code.attributes('aria-label')).toBe('QR code for your authenticator app');
        // Four modules of quiet zone, then the top edge of the corner mark.
        const modules = code.get('path').attributes('d');
        expect(modules).toMatch(/^M4 4h1v1h-1zM5 4h1v1h-1zM6 4h1v1h-1zM7 4h1v1h-1zM8 4h1v1h-1zM9 4h1v1h-1zM10 4h/);
        expect(modules).not.toContain('M11 4h');
        expect(wrapper.find('img').exists()).toBe(false);

        const other = mount(TwoFactorSetup, { props: { qrUri: uri.replace('3PXP', '3PXQ') } });
        expect(other.get('svg[role="img"] path').attributes('d')).not.toBe(modules);
        other.unmount();
    });

    it('shows the key to type when the code cannot be scanned', () => {
        setup(uri);
        expect(wrapper.get('[data-testid="esc-setup-key"]').text()).toBe('JBSWY3DPEHPK3PXP');
        expect(wrapper.text()).toContain(uri);
    });

    it('still shows a URI that is too long for a QR code or has no key', () => {
        setup(`otpauth://totp/${'a'.repeat(4000)}`);
        expect(wrapper.find('svg[role="img"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="esc-setup-key"]').exists()).toBe(false);
        expect(wrapper.text()).toContain('otpauth://totp/');
    });
});
