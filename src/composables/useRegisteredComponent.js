import { getCurrentInstance } from 'vue';

/**
 * Look up a component that a plugin registered on the app. Plugins made with
 * defineEscalatedPlugin() register theirs when the host calls app.use(plugin).
 * The plugin is named by its slug, or else by its name, and only its own components are
 * returned: two plugins may use the same component name.
 *
 * @returns {(plugin: string, component: string) => Object|undefined}
 */
export function useRegisteredComponent() {
    const { $escalatedComponents: plugins = [] } = getCurrentInstance().appContext.config.globalProperties;

    return (plugin, component) => {
        if (!plugin) return undefined;
        const owner = plugins.find(({ slug }) => slug === plugin) ?? plugins.find(({ name }) => name === plugin);

        return owner?.components.get(component);
    };
}
