import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/**
 * The notices of the libraries inside the bundle, which the minifier drops. A
 * short license (MIT) is given in full, a long one by its name with a link to
 * the source, as the MPL that DOMPurify offers asks for.
 */
function licenseNotices(modules) {
    const roots = new Set();
    for (const id of modules) {
        const root = id.replaceAll('\\', '/').match(/^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
        if (root && !root.includes('/node_modules/@escalated-dev/')) roots.add(root);
    }
    const short = new Map();
    const long = [];
    for (const root of [...roots].sort()) {
        const pkg = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'));
        const file = ['LICENSE', 'LICENSE.md', 'license'].map((name) => `${root}/${name}`).find(existsSync);
        const text = file ? readFileSync(file, 'utf8').replaceAll('\r\n', '\n').trim() : '';
        const name = `${pkg.name} ${pkg.version}`;
        if (text && text.length < 2000) {
            short.set(text, [...(short.get(text) ?? []), name]);
        } else {
            const source = String(pkg.repository?.url ?? pkg.repository ?? pkg.homepage)
                .replace(/^git\+/, '')
                .replace(/^git:/, 'https:')
                .replace(/\.git$/, '');
            long.push(`${name}, license ${pkg.license}. Source and license: ${source}`);
        }
    }
    const notices = [...long, ...[...short].map(([text, names]) => `${names.join(', ')}\n\n${text}`)];
    return `/*!\nThis file contains:\n\n${notices.join('\n\n').replaceAll('*/', '* /')}\n*/\n`;
}

/**
 * Builds the standalone widget bundle (dist/widget/escalated-widget.js): one
 * IIFE with Vue included, loadable with a plain <script> tag on any site.
 * Backends serve it at {widgetPath}/embed.js.
 *
 * Component <style> blocks would normally land in a separate .css file that
 * a shadow root never sees, so they are moved into the script, where the
 * loader adds them to each widget's shadow root.
 */
function inlineCssIntoShadowRoot() {
    return {
        name: 'escalated-inline-widget-css',
        apply: 'build',
        enforce: 'post',
        generateBundle(_, bundle) {
            const styles = Object.values(bundle).filter(
                (file) => file.type === 'asset' && file.fileName.endsWith('.css'),
            );
            // Drop Vite's internal /*$vite$:N*/ chunk markers; they are build
            // bookkeeping, not styles.
            const css = styles.map((file) => String(file.source).replace(/\/\*\$vite\$:\d+\*\//g, '')).join('\n');
            for (const file of styles) delete bundle[file.fileName];
            const entry = Object.values(bundle).find((file) => file.type === 'chunk' && file.isEntry);
            entry.code = `/*! @escalated-dev/escalated ${version} widget | MIT */\n${licenseNotices(Object.keys(entry.modules))}globalThis.__ESCALATED_WIDGET_CSS__=${JSON.stringify(css)};\n${entry.code}`;
        },
    };
}

export default defineConfig({
    plugins: [vue(), inlineCssIntoShadowRoot()],
    // The widget's CSS is plain; skip the package's Tailwind PostCSS setup.
    css: { postcss: { plugins: [] } },
    define: {
        'process.env.NODE_ENV': JSON.stringify('production'),
        __VUE_OPTIONS_API__: 'true',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    build: {
        outDir: 'dist/widget',
        emptyOutDir: true,
        cssCodeSplit: false,
        sourcemap: false,
        lib: {
            entry: 'src/widget/index.js',
            name: 'EscalatedWidgetBundle',
            formats: ['iife'],
            fileName: () => 'escalated-widget.js',
        },
    },
});
