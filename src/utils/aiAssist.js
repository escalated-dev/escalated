import { requestHeaders } from './http';

/**
 * AI assist (docs/ai-assist.md in each backend): the provider presets the
 * admin page offers, and the JSON calls the agent and admin screens make.
 */

/**
 * Presets fill the driver and base URL of a new connection. "Custom" leaves
 * them to the admin (Azure OpenAI, a proxy, any other OpenAI-compatible
 * server).
 */
export const AI_PRESETS = [
    { key: 'openai', label: 'OpenAI (ChatGPT)', driver: 'openai_compatible', baseUrl: 'https://api.openai.com/v1' },
    { key: 'anthropic', label: 'Anthropic (Claude)', driver: 'anthropic', baseUrl: 'https://api.anthropic.com' },
    { key: 'openrouter', label: 'OpenRouter', driver: 'openai_compatible', baseUrl: 'https://openrouter.ai/api/v1' },
    {
        key: 'gemini',
        label: 'Google Gemini',
        driver: 'openai_compatible',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    },
    { key: 'mistral', label: 'Mistral', driver: 'openai_compatible', baseUrl: 'https://api.mistral.ai/v1' },
    { key: 'groq', label: 'Groq', driver: 'openai_compatible', baseUrl: 'https://api.groq.com/openai/v1' },
    { key: 'deepseek', label: 'DeepSeek', driver: 'openai_compatible', baseUrl: 'https://api.deepseek.com/v1' },
    { key: 'xai', label: 'xAI', driver: 'openai_compatible', baseUrl: 'https://api.x.ai/v1' },
    {
        key: 'ollama',
        label: 'Ollama (local)',
        driver: 'openai_compatible',
        baseUrl: 'http://localhost:11434/v1',
        local: true,
    },
    {
        key: 'lmstudio',
        label: 'LM Studio (local)',
        driver: 'openai_compatible',
        baseUrl: 'http://localhost:1234/v1',
        local: true,
    },
    { key: 'custom', label: 'Custom', driver: 'openai_compatible', baseUrl: '' },
];

/** The preset a saved connection matches, or `custom`. */
export function presetFor(driver, baseUrl) {
    const url = String(baseUrl || '').replace(/\/+$/, '');
    const match = AI_PRESETS.find(
        (preset) => preset.key !== 'custom' && preset.driver === driver && preset.baseUrl === url,
    );
    return match ? match.key : 'custom';
}

/** The rewrite actions every backend accepts on `POST {agent prefix}/ai/rewrite`. */
export const REWRITE_ACTIONS = ['improve', 'shorten', 'formal', 'friendly', 'proofread', 'translate'];

/**
 * POST JSON to an AI assist endpoint and return the parsed answer. Throws an
 * Error whose message is the backend's (`{ message }`), with `status` set.
 */
export async function postAi(url, body = {}, { method = 'POST' } = {}) {
    const init = {
        method,
        credentials: 'same-origin',
        headers: requestHeaders({ json: method !== 'GET', url }),
    };
    if (method !== 'GET') init.body = JSON.stringify(body);

    let res;
    try {
        res = await fetch(url, init);
    } catch {
        const error = new Error('');
        error.status = 0;
        throw error;
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
        const firstError = data?.errors ? Object.values(data.errors).flat()[0] : null;
        const error = new Error(
            (typeof data?.message === 'string' && data.message) || (typeof firstError === 'string' ? firstError : ''),
        );
        error.status = res.status;
        throw error;
    }
    return data || {};
}
