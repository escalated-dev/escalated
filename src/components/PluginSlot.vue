<script setup>
import { defineAsyncComponent, h } from 'vue';
import { useRegisteredComponent } from '../composables/useRegisteredComponent';

defineProps({
    slot: {
        type: String,
        required: true,
    },
    components: {
        type: Array,
        default: () => [],
    },
});

// Error fallback component rendered when a plugin component fails to load
const ErrorFallback = {
    props: ['error', 'plugin', 'component'],
    render() {
        return h(
            'div',
            {
                class: 'rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-400',
            },
            `Plugin "${this.plugin}" failed to load component "${this.component}"`,
        );
    },
};

// Loading placeholder component
const LoadingFallback = {
    render() {
        return h(
            'div',
            {
                class: 'animate-pulse rounded-lg bg-white/[0.03] px-3 py-2',
            },
            [h('div', { class: 'h-4 w-24 rounded bg-white/[0.06]' })],
        );
    },
};

const registered = useRegisteredComponent();

// Use the component a plugin registered on the app, or load it from the host
// app's plugins directory. A built app has only the registered ones.
const loadPluginComponent = (plugin, component) => {
    if (registered(plugin, component)) return registered(plugin, component);

    return defineAsyncComponent({
        loader: () => import(`../../../../plugins/escalated/${plugin}/resources/js/Components/${component}.vue`),
        loadingComponent: LoadingFallback,
        errorComponent: {
            props: ['error'],
            render() {
                return h(ErrorFallback, { error: this.error, plugin, component });
            },
        },
        delay: 100,
        timeout: 10000,
    });
};
</script>

<template>
    <template v-if="components?.length > 0">
        <component
            :is="loadPluginComponent(pluginComp.plugin, pluginComp.component)"
            v-for="(pluginComp, index) in components"
            :key="`${slot}-${pluginComp.plugin}-${pluginComp.component}-${index}`"
            v-bind="pluginComp.data || {}"
        />
    </template>
</template>
