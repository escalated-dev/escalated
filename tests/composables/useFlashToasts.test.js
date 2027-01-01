import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { createInertiaApp, http, router } from '@inertiajs/vue3';
import { clearToasts, useAgentToasts } from '../../src/composables/useAgentToasts';
import { useFlashToasts } from '../../src/composables/useFlashToasts';

/** Against the real Inertia client, which decides what a partial reload keeps. */
const { toasts } = useAgentToasts();
const texts = () => toasts.value.map((item) => item.message ?? item.text);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const Page = { setup: () => (useFlashToasts(), () => h('main')) };

let app;
let count;
function page(props) {
    return { component: 'Page', url: '/', version: '1', props: { errors: {}, count: ++count, ...props } };
}

beforeEach(async () => {
    count = 0;
    http.setClient({
        request: async ({ headers }) => {
            const only = Object.entries(headers).find(([name]) => /partial-data/i.test(name))?.[1];
            await pause(only ? 10 : 50);
            const props = !only || only.includes('flash') ? { flash: { success: 'Saved.' } } : {};
            return { status: 200, data: JSON.stringify(page(props)), headers: { 'x-inertia': 'true' } };
        },
    });
    document.body.innerHTML = '<div id="app"></div>';
    await createInertiaApp({
        page: page({ flash: { success: 'Saved.' } }),
        resolve: () => Page,
        setup: ({ el, App, props, plugin }) => {
            app = createApp({ render: () => h(App, props) }).use(plugin);
            app.mount(el);
        },
        progress: false,
    });
    await pause(20);
    expect(texts()).toHaveLength(1);
    clearToasts();
});
afterEach(() => {
    app.unmount();
    clearToasts();
});

const reload = (only) => new Promise((onFinish) => router.reload({ only, onFinish }));
const save = (options) => new Promise((onFinish) => router.post('/', {}, { ...options, onFinish }));

it('does not repeat a message that a partial reload kept', async () => {
    await reload(['count']);
    expect(texts()).toHaveLength(0);
});

it('shows the same message again when a visit brings it again', async () => {
    await save();
    await pause(10);
    expect(texts()).toHaveLength(1);
});

it('shows the same message again when a partial reload asked for it', async () => {
    await reload(['flash']);
    await pause(10);
    expect(texts()).toHaveLength(1);
});

it('does not repeat a kept message when an overlapping visit is cancelled', async () => {
    let token;
    const saving = save({ onCancelToken: (value) => (token = value) });
    const unsubscribe = router.on('success', () => token.cancel());
    await reload(['count']);
    await saving;
    unsubscribe();
    await pause(10);
    expect(texts()).toHaveLength(0);
});
