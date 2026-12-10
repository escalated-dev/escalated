import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import AiAssist from '../../src/pages/Admin/Settings/AiAssist.vue';

/**
 * Admin > Settings > AI assist. What matters: presets fill the base URL, the
 * key is never shown and a blank key keeps the saved one, Test and Fetch
 * models send the form as it stands, and turning AI assist on needs an
 * active connection.
 */
const forms = [];
const routerCalls = [];

vi.mock('@inertiajs/vue3', () => ({
    useForm: vi.fn((data) => {
        const initial = { ...data };
        const form = reactive({
            ...data,
            processing: false,
            errors: {},
            post: vi.fn(),
            put: vi.fn(),
            reset: vi.fn(() => Object.assign(form, initial)),
            clearErrors: vi.fn(),
        });
        forms.push(form);
        return form;
    }),
    usePage: vi.fn(() => ({ props: { escalated: { prefix: 'support' } } })),
    router: { delete: vi.fn((...args) => routerCalls.push(['delete', ...args])) },
}));

const route = vi.fn((name, params) => `/r/${name}${params !== undefined ? `/${params}` : ''}`);
let fetchMock;
let wrapper;

const settings = {
    ai_enabled: false,
    ai_default_connection_id: null,
    ai_feature_suggest_reply: true,
    ai_feature_summarize: true,
    ai_feature_rewrite: true,
    ai_instructions: '',
    ai_include_internal_notes: false,
    ai_include_customer_email: false,
    ai_knowledge_base: true,
    ai_max_output_tokens: 800,
    ai_temperature: 0.3,
    ai_requests_per_minute: 10,
    ai_log_content: false,
};

const openAi = {
    id: 3,
    name: 'OpenAI',
    driver: 'openai_compatible',
    base_url: 'https://api.openai.com/v1',
    model: 'gpt-test',
    is_active: true,
    api_key_set: true,
};

function mountPage(props = {}) {
    forms.length = 0;
    wrapper = mount(AiAssist, {
        props: { settings, connections: [], drivers: ['openai_compatible', 'anthropic'], usage: [], ...props },
        global: { stubs: { EscalatedLayout: { template: '<div><slot /></div>' } } },
    });
    return wrapper;
}

const settingsForm = () => forms[0];
const connectionForm = () => forms[1];

function answer(status, data) {
    fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: () => Promise.resolve(data) });
}

beforeEach(() => {
    vi.stubGlobal('route', route);
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('confirm', () => true);
    routerCalls.length = 0;
});

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
});

describe('Admin/Settings/AiAssist', () => {
    it('cannot be turned on until there is an active connection', () => {
        mountPage();
        expect(wrapper.get('[data-testid="esc-ai-enabled"]').attributes('disabled')).toBeDefined();
        expect(wrapper.get('[data-testid="esc-ai-needs-connection"]').text()).toContain('Add a connection');
        expect(wrapper.text()).toContain('No connections yet.');
    });

    it('turns on and saves every setting', async () => {
        mountPage({ connections: [openAi] });
        expect(wrapper.find('[data-testid="esc-ai-needs-connection"]').exists()).toBe(false);
        await wrapper.get('[data-testid="esc-ai-enabled"]').trigger('click');
        await wrapper.get('[data-testid="esc-ai_feature_summarize"]').trigger('click');
        await wrapper.get('[data-testid="esc-ai_include_internal_notes"]').trigger('click');
        await wrapper.get('[data-testid="esc-ai-instructions"]').setValue('Sign off as Support.');
        await wrapper.get('[data-testid="esc-ai-settings-form"]').trigger('submit');

        expect(settingsForm().post).toHaveBeenCalledWith('/r/escalated.admin.settings.ai.update', expect.any(Object));
        expect(settingsForm()).toMatchObject({
            ai_enabled: true,
            ai_feature_summarize: false,
            ai_include_internal_notes: true,
            ai_instructions: 'Sign off as Support.',
        });
    });

    it('shows whether a key is saved, never the key', () => {
        mountPage({ connections: [openAi, { ...openAi, id: 4, name: 'Ollama', api_key_set: false }] });
        const states = wrapper.findAll('[data-testid="esc-ai-key-state"]').map((el) => el.text());
        expect(states).toEqual(['Key saved', 'No key']);
    });

    it('fills the base URL from a preset when adding a connection', async () => {
        mountPage();
        await wrapper.get('[data-testid="esc-ai-add-connection"]').trigger('click');
        expect(connectionForm().base_url).toBe('https://api.openai.com/v1');
        expect(connectionForm().name).toBe('OpenAI (ChatGPT)');

        const preset = wrapper.get('[data-testid="esc-ai-preset"]');
        await preset.setValue('groq');
        expect(connectionForm().base_url).toBe('https://api.groq.com/openai/v1');
        expect(connectionForm().name).toBe('Groq');
        expect(connectionForm().driver).toBe('openai_compatible');

        await preset.setValue('anthropic');
        expect(connectionForm().driver).toBe('anthropic');
        expect(connectionForm().base_url).toBe('https://api.anthropic.com');

        await preset.setValue('ollama');
        expect(connectionForm().base_url).toBe('http://localhost:11434/v1');

        const options = preset.findAll('option').map((o) => o.text());
        expect(options).toEqual([
            'OpenAI (ChatGPT)',
            'Anthropic (Claude)',
            'OpenRouter',
            'Google Gemini',
            'Mistral',
            'Groq',
            'DeepSeek',
            'xAI',
            'Ollama (local)',
            'LM Studio (local)',
            'Custom',
        ]);

        await wrapper.get('[data-testid="esc-ai-model"]').setValue('llama3.2');
        await wrapper.get('[data-testid="esc-ai-connection-form"]').trigger('submit');
        expect(connectionForm().post).toHaveBeenCalledWith(
            '/r/escalated.admin.settings.ai.connections.store',
            expect.any(Object),
        );
    });

    it('offers only the drivers the backend supports', async () => {
        mountPage({ drivers: ['openai_compatible'] });
        await wrapper.get('[data-testid="esc-ai-add-connection"]').trigger('click');
        const options = wrapper
            .get('[data-testid="esc-ai-preset"]')
            .findAll('option')
            .map((o) => o.text());
        expect(options).not.toContain('Anthropic (Claude)');
    });

    it('edits a connection with a blank key field, and keeps the preset it matches', async () => {
        mountPage({ connections: [openAi] });
        await wrapper
            .findAll('button')
            .find((b) => b.text() === 'Edit')
            .trigger('click');

        expect(connectionForm().api_key).toBe('');
        expect(wrapper.get('[data-testid="esc-ai-api-key"]').attributes('placeholder')).toBe(
            'Leave blank to keep the saved key',
        );
        expect(wrapper.get('[data-testid="esc-ai-preset"]').element.value).toBe('openai');

        await wrapper.get('[data-testid="esc-ai-model"]').setValue('gpt-new');
        await wrapper.get('[data-testid="esc-ai-connection-form"]').trigger('submit');
        expect(connectionForm().put).toHaveBeenCalledWith(
            '/r/escalated.admin.settings.ai.connections.update/3',
            expect.any(Object),
        );
    });

    it('tests the form as it stands and shows the answer', async () => {
        answer(200, { ok: true, message: 'Connected. The model answered in 420 ms.' });
        mountPage({ connections: [openAi] });
        await wrapper
            .findAll('button')
            .find((b) => b.text() === 'Edit')
            .trigger('click');
        await wrapper.get('[data-testid="esc-ai-model"]').setValue('gpt-other');
        await wrapper.get('[data-testid="esc-ai-test"]').trigger('click');
        await flushPromises();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('/r/escalated.admin.settings.ai.test');
        expect(JSON.parse(init.body)).toEqual({
            connection_id: 3,
            driver: 'openai_compatible',
            base_url: 'https://api.openai.com/v1',
            api_key: '',
            model: 'gpt-other',
        });
        expect(wrapper.get('[data-testid="esc-ai-check-result"]').text()).toBe(
            'Connected. The model answered in 420 ms.',
        );
    });

    it('shows a failed test in the error colour', async () => {
        answer(200, { ok: false, message: 'The provider answered 401: Invalid key.' });
        mountPage();
        await wrapper.get('[data-testid="esc-ai-add-connection"]').trigger('click');
        await wrapper.get('[data-testid="esc-ai-model"]').setValue('gpt-test');
        await wrapper.get('[data-testid="esc-ai-test"]').trigger('click');
        await flushPromises();

        const result = wrapper.get('[data-testid="esc-ai-check-result"]');
        expect(result.text()).toBe('The provider answered 401: Invalid key.');
        expect(result.classes()).toContain('text-[var(--esc-danger)]');
    });

    it('fetches models into the model suggestions', async () => {
        answer(200, { models: ['gpt-a', 'gpt-b'] });
        mountPage();
        await wrapper.get('[data-testid="esc-ai-add-connection"]').trigger('click');
        await wrapper.get('[data-testid="esc-ai-fetch-models"]').trigger('click');
        await flushPromises();

        expect(fetchMock.mock.calls[0][0]).toBe('/r/escalated.admin.settings.ai.models');
        const options = wrapper.findAll('#esc-ai-models option').map((o) => o.attributes('value'));
        expect(options).toEqual(['gpt-a', 'gpt-b']);
        expect(wrapper.get('[data-testid="esc-ai-check-result"]').text()).toContain('2 models found');
    });

    it('shows the backend message when models cannot be fetched', async () => {
        answer(422, { message: 'The provider answered 404.' });
        mountPage();
        await wrapper.get('[data-testid="esc-ai-add-connection"]').trigger('click');
        await wrapper.get('[data-testid="esc-ai-fetch-models"]').trigger('click');
        await flushPromises();
        expect(wrapper.get('[data-testid="esc-ai-check-result"]').text()).toBe('The provider answered 404.');
    });

    it('deletes a connection after confirming', async () => {
        mountPage({ connections: [openAi] });
        await wrapper
            .findAll('button')
            .find((b) => b.text() === 'Delete')
            .trigger('click');
        expect(routerCalls[0][1]).toBe('/r/escalated.admin.settings.ai.connections.destroy/3');
    });

    it('lists recent requests and refreshes them', async () => {
        const row = {
            id: 1,
            created_at: '2026-12-09T10:00:00Z',
            agent: 'Mike Agent',
            feature: 'suggest_reply',
            connection: 'OpenAI',
            model: 'gpt-test',
            input_tokens: 1200,
            output_tokens: 140,
            duration_ms: 2300,
            status: 'error',
            error: 'The provider answered 429: Rate limit reached.',
        };
        mountPage({ usage: [row] });
        const table = wrapper.get('[data-testid="esc-ai-usage"]');
        expect(table.text()).toContain('Mike Agent');
        expect(table.text()).toContain('Suggest reply');
        expect(table.text()).toContain('1200 / 140');
        expect(table.text()).toContain('2.3 s');
        expect(table.text()).toContain('Failed');
        expect(table.text()).toContain('Rate limit reached.');

        answer(200, { data: [] });
        await wrapper.get('[data-testid="esc-ai-usage-refresh"]').trigger('click');
        await flushPromises();
        expect(fetchMock).toHaveBeenCalledWith(
            '/r/escalated.admin.settings.ai.usage',
            expect.objectContaining({ method: 'GET' }),
        );
        expect(wrapper.text()).toContain('No requests yet.');
    });

    it('falls back to the documented paths when the host has no named routes', async () => {
        vi.stubGlobal(
            'route',
            vi.fn(() => {
                throw new Error('unknown route');
            }),
        );
        answer(200, { data: [] });
        mountPage();
        await wrapper.get('[data-testid="esc-ai-usage-refresh"]').trigger('click');
        await flushPromises();
        expect(fetchMock.mock.calls[0][0]).toBe('/support/admin/settings/ai/usage');
    });
});
