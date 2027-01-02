import { getCurrentInstance } from 'vue';

/**
 * Look up components that plugins registered on the app. Plugins made with
 * defineEscalatedPlugin() register theirs when the host calls app.use(plugin).
 *
 * @returns {(name: string) => Object|undefined}
 */
export function useRegisteredComponent() {
    const { components } = getCurrentInstance().appContext;

    return (name) => (Object.hasOwn(components, name) ? components[name] : undefined);
}
