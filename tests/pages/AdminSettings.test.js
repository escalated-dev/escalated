import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import Settings from '../../src/pages/Admin/Settings.vue';

let initialData;
let submittedData;

// Stub Inertia
const mockForm = {
    guest_tickets_enabled: true,
    allow_customer_close: false,
    auto_close_resolved_after_days: 7,
    max_attachments_per_reply: 5,
    max_attachment_size_kb: 10240,
    ticket_reference_prefix: 'ESC',
    inbound_email_enabled: false,
    inbound_email_adapter: 'mailgun',
    inbound_email_address: '',
    mailgun_signing_key: '',
    postmark_inbound_token: '',
    ses_region: '',
    ses_topic_arn: '',
    imap_host: '',
    imap_port: 993,
    imap_encryption: 'ssl',
    imap_username: '',
    imap_password: '',
    imap_mailbox: 'INBOX',
    show_powered_by: true,
    knowledge_base_enabled: true,
    knowledge_base_public: true,
    knowledge_base_feedback_enabled: true,
    processing: false,
    recentlySuccessful: false,
    post: vi.fn(),
    cancel: vi.fn(),
    clearErrors: vi.fn(),
    defaults: vi.fn((data) => {
        initialData = data;
    }),
    reset: vi.fn(() => {
        Object.assign(mockForm, initialData);
    }),
    transform: vi.fn((callback) => {
        mockForm.submitTransform = callback;
        return mockForm;
    }),
};

vi.mock('@inertiajs/vue3', () => ({
    useForm: vi.fn((data) => {
        // Copy initial data into mockForm
        Object.assign(mockForm, data);
        initialData = data;
        mockForm.post.mockImplementation(() => {
            const values = Object.fromEntries(Object.keys(initialData).map((key) => [key, mockForm[key]]));
            submittedData = mockForm.submitTransform ? mockForm.submitTransform(values) : values;
        });
        return mockForm;
    }),
    usePage: vi.fn(() => ({
        props: { escalated: { prefix: 'support' } },
    })),
    Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
}));

vi.stubGlobal(
    'route',
    vi.fn(() => '/mocked-route'),
);

function mountSettings(settingsOverrides = {}, extraProps = {}) {
    return mount(Settings, {
        props: {
            settings: {
                guest_tickets_enabled: true,
                allow_customer_close: false,
                auto_close_resolved_after_days: 7,
                max_attachments_per_reply: 5,
                max_attachment_size_kb: 10240,
                ticket_reference_prefix: 'ESC',
                knowledge_base_enabled: true,
                knowledge_base_public: true,
                knowledge_base_feedback_enabled: true,
                show_powered_by: true,
                ...settingsOverrides,
            },
            ...extraProps,
        },
        global: {
            stubs: {
                EscalatedLayout: {
                    template: '<div><slot /></div>',
                },
                PluginSlot: true,
            },
        },
    });
}

describe('Admin/Settings - Knowledge Base toggles', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Reset form state
        mockForm.knowledge_base_enabled = true;
        mockForm.knowledge_base_public = true;
        mockForm.knowledge_base_feedback_enabled = true;
    });

    // ----------------------------------------------------------------
    // KB toggle fields render
    // ----------------------------------------------------------------
    describe('KB toggle fields render', () => {
        it('renders Knowledge Base section heading', () => {
            const wrapper = mountSettings();
            expect(wrapper.text()).toContain('Knowledge Base');
        });

        it('renders "Enable Knowledge Base" toggle label', () => {
            const wrapper = mountSettings();
            expect(wrapper.text()).toContain('Enable Knowledge Base');
        });

        it('renders "Public Access" toggle label', () => {
            const wrapper = mountSettings();
            expect(wrapper.text()).toContain('Public Access');
        });

        it('renders "Article Feedback" toggle label', () => {
            const wrapper = mountSettings();
            expect(wrapper.text()).toContain('Article Feedback');
        });

        it('renders description text for KB toggles', () => {
            const wrapper = mountSettings();
            expect(wrapper.text()).toContain('Show the knowledge base to customers and visitors');
            expect(wrapper.text()).toContain('Allow unauthenticated visitors to browse the knowledge base');
            expect(wrapper.text()).toContain('Show helpful / not helpful buttons on articles');
        });
    });

    // ----------------------------------------------------------------
    // Toggle state reflects form data
    // ----------------------------------------------------------------
    describe('toggle state reflects form data', () => {
        it('KB enabled toggle shows emerald (active) when enabled', () => {
            const wrapper = mountSettings({ knowledge_base_enabled: true });
            // Find all toggle buttons — KB section has 3 toggles
            const allToggles = wrapper.findAll('button[type="button"]');
            // The KB enabled toggle is after General and Inbound Email toggles
            // Find by looking for the one nearest to "Enable Knowledge Base" text
            const kbSection = wrapper.findAll('h3').find((h) => h.text() === 'Knowledge Base');
            const kbContainer = kbSection.element.closest('div.rounded-xl');
            const kbToggles = Array.from(kbContainer.querySelectorAll('button[type="button"]'));
            expect(kbToggles[0].className).toContain('bg-emerald-500');
        });

        it('KB enabled toggle shows neutral (inactive) when disabled', () => {
            mockForm.knowledge_base_enabled = false;
            const wrapper = mountSettings({ knowledge_base_enabled: false });
            const kbSection = wrapper.findAll('h3').find((h) => h.text() === 'Knowledge Base');
            const kbContainer = kbSection.element.closest('div.rounded-xl');
            const kbToggles = Array.from(kbContainer.querySelectorAll('button[type="button"]'));
            expect(kbToggles[0].className).toContain('bg-neutral-700');
        });

        it('clicking KB enabled toggle flips form value', async () => {
            const wrapper = mountSettings({ knowledge_base_enabled: true });
            const kbSection = wrapper.findAll('h3').find((h) => h.text() === 'Knowledge Base');
            const kbContainer = kbSection.element.closest('div.rounded-xl');
            const kbToggles = Array.from(kbContainer.querySelectorAll('button[type="button"]'));

            // The toggle is a native element, use wrapper to click
            const toggleWrapper = wrapper.findAll('button[type="button"]').filter((b) => b.element === kbToggles[0]);
            await toggleWrapper[0].trigger('click');

            expect(mockForm.knowledge_base_enabled).toBe(false);
        });

        it('Public Access toggle reflects form state', () => {
            mockForm.knowledge_base_public = true;
            const wrapper = mountSettings({ knowledge_base_public: true });
            const kbSection = wrapper.findAll('h3').find((h) => h.text() === 'Knowledge Base');
            const kbContainer = kbSection.element.closest('div.rounded-xl');
            const kbToggles = Array.from(kbContainer.querySelectorAll('button[type="button"]'));
            // Second toggle is Public Access
            expect(kbToggles[1].className).toContain('bg-emerald-500');
        });

        it('Article Feedback toggle reflects form state', () => {
            mockForm.knowledge_base_feedback_enabled = false;
            const wrapper = mountSettings({ knowledge_base_feedback_enabled: false });
            const kbSection = wrapper.findAll('h3').find((h) => h.text() === 'Knowledge Base');
            const kbContainer = kbSection.element.closest('div.rounded-xl');
            const kbToggles = Array.from(kbContainer.querySelectorAll('button[type="button"]'));
            // Third toggle is Article Feedback
            expect(kbToggles[2].className).toContain('bg-neutral-700');
        });
    });
});

describe('backend settings capabilities', () => {
    it('preserves invalid input and errors when validation returns fresh props for the same account', async () => {
        const wrapper = mountSettings({}, { supported_settings: ['show_powered_by'] });
        mockForm.show_powered_by = false;
        mockForm.errors = { show_powered_by: 'Could not save.' };
        await wrapper.setProps({
            settings: { show_powered_by: true },
            supported_settings: ['show_powered_by'],
        });
        expect(mockForm.show_powered_by).toBe(false);
        expect(mockForm.errors).toEqual({ show_powered_by: 'Could not save.' });
        expect(mockForm.cancel).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    it('only exposes widget department choices when supported, including as the only capability', async () => {
        const wrapper = mountSettings(
            { widget_enabled: true },
            {
                departments: [{ id: 5, name: 'Billing' }],
                supported_settings: ['widget_color'],
            },
        );
        expect(wrapper.text()).not.toContain('Select which departments');
        await wrapper.setProps({ supported_settings: ['widget_departments'] });
        expect(wrapper.text()).toContain('Select which departments');
        await wrapper.find('input[type="checkbox"]').setValue(true);
        await wrapper.find('form').trigger('submit');
        expect(submittedData).toEqual({ widget_departments: '5' });
        wrapper.unmount();
    });

    it('lets admins list the sites that may embed the widget, only when supported', async () => {
        const wrapper = mountSettings(
            { widget_enabled: true, widget_allowed_origins: 'https://shop.example.com' },
            { supported_settings: ['widget_enabled'] },
        );
        expect(wrapper.find('#widget-allowed-origins').exists()).toBe(false);

        await wrapper.setProps({ supported_settings: ['widget_enabled', 'widget_allowed_origins'] });
        const field = wrapper.find('#widget-allowed-origins');
        expect(field.element.value).toBe('https://shop.example.com');
        const origins = ['https://shop.example.com', 'https://*.brand.test'].join('\n');
        await field.setValue(origins);
        await wrapper.find('form').trigger('submit');

        expect(submittedData).toEqual({ widget_enabled: true, widget_allowed_origins: origins });
        wrapper.unmount();
    });

    it('gives an embed snippet with an absolute script URL that works on other sites', () => {
        const wrapper = mountSettings({ widget_enabled: true });

        expect(wrapper.text()).toContain(`<script src="${window.location.origin}/support/widget/embed.js"`);
        wrapper.unmount();
    });

    it('replaces values and clears credentials when Inertia reuses the page for another account', async () => {
        const wrapper = mountSettings({ imap_password: 'account-a-secret', show_powered_by: true });
        await wrapper.setProps({
            settings: { show_powered_by: false },
            supported_settings: ['show_powered_by'],
            update_url: '/account-b/settings',
        });
        expect(mockForm.imap_password).toBe('');
        expect(mockForm.cancel).toHaveBeenCalled();
        await wrapper.find('form').trigger('submit');
        expect(submittedData).toEqual({ show_powered_by: false });
        expect(mockForm.post).toHaveBeenCalledWith('/account-b/settings');
        wrapper.unmount();
    });
    it('shows and submits only supported fields using the supplied endpoint', async () => {
        const fields = [
            'knowledge_base_enabled',
            'knowledge_base_public',
            'knowledge_base_feedback_enabled',
            'show_powered_by',
        ];
        const wrapper = mountSettings({}, { supported_settings: fields, update_url: '/help/admin/settings' });
        expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual(['Knowledge Base', 'Branding']);
        expect(wrapper.text()).not.toContain('Guest Tickets');
        expect(wrapper.text()).not.toContain('Support Widget');
        expect(wrapper.findAll('button[type="button"]')).toHaveLength(4);
        await wrapper.find('form').trigger('submit');
        expect(mockForm.post).toHaveBeenCalledWith('/help/admin/settings');
        expect(submittedData).toEqual({
            knowledge_base_enabled: true,
            knowledge_base_public: true,
            knowledge_base_feedback_enabled: true,
            show_powered_by: true,
        });
        wrapper.unmount();
    });

    it('hides individual unsupported controls within a supported section', async () => {
        const wrapper = mountSettings({}, { supported_settings: ['knowledge_base_public'] });
        expect(wrapper.findAll('h3').map((heading) => heading.text())).toEqual(['Knowledge Base']);
        expect(wrapper.findAll('button[type="button"]')).toHaveLength(1);
        await wrapper.find('form').trigger('submit');
        expect(submittedData).toEqual({ knowledge_base_public: true });
        wrapper.unmount();
    });

    it('retains the complete legacy payload when capabilities are omitted', async () => {
        const wrapper = mountSettings();
        await wrapper.find('form').trigger('submit');
        expect(Object.keys(submittedData)).toHaveLength(54);
        expect(submittedData.guest_tickets_enabled).toBe(true);
        expect(mockForm.post).toHaveBeenCalledWith('/mocked-route');
        wrapper.unmount();
    });

    it('does not post hidden defaults when the backend exposes no editable settings', async () => {
        const wrapper = mountSettings({}, { supported_settings: [] });
        expect(wrapper.findAll('h3')).toHaveLength(0);
        await wrapper.find('form').trigger('submit');
        expect(submittedData).toEqual({});
        wrapper.unmount();
    });
});

describe('Admin/Settings - inbound email notice', () => {
    it('shows the backend notice when it cannot receive email yet', () => {
        const notice = 'Inbound email is switched off in the application config.';
        const wrapper = mountSettings(
            {},
            { inbound_email_notice: notice, supported_settings: ['guest_tickets_enabled'] },
        );

        expect(wrapper.get('[data-testid="inbound-email-notice"]').text()).toContain(notice);
    });

    it('shows no notice by default', () => {
        expect(mountSettings().find('[data-testid="inbound-email-notice"]').exists()).toBe(false);
    });
});

describe('Admin/Settings - links to settings pages of their own', () => {
    it('lists nothing when the backend sends no setting_pages', () => {
        const wrapper = mountSettings();
        expect(wrapper.find('[data-testid="settings-pages"]').exists()).toBe(false);
    });

    it('links each page the backend sends, with its description', () => {
        const wrapper = mountSettings(
            {},
            {
                setting_pages: [
                    {
                        key: 'mcp',
                        label: 'MCP server',
                        description: 'Let agents connect AI assistants.',
                        url: '/support/admin/settings/mcp',
                    },
                    { key: 'broken', label: 'No URL' },
                ],
            },
        );
        const nav = wrapper.find('[data-testid="settings-pages"]');
        expect(nav.text()).toContain('More settings');
        const links = nav.findAll('a');
        expect(links).toHaveLength(1);
        expect(links[0].attributes('href')).toBe('/support/admin/settings/mcp');
        expect(links[0].text()).toBe('MCP server');
        expect(nav.text()).toContain('Let agents connect AI assistants.');
    });
});
