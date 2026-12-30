import DOMPurify from 'dompurify';

/**
 * Sanitize HTML before it reaches v-html.
 *
 * Message bodies come from customers, guests and inbound email, so only known
 * HTML elements and attributes are kept. Anything else, SVG and MathML
 * included, is dropped. Do not turn this into a list of things to remove.
 */

// Allowed by the HTML profile, but they have no place in a message: they
// restyle the page or imitate its controls.
const FORBIDDEN_TAGS = [
    'style',
    'form',
    'input',
    'textarea',
    'button',
    'select',
    'option',
    'optgroup',
    'datalist',
    'fieldset',
    'dialog',
];

const BASE_CONFIG = {
    USE_PROFILES: { html: true },
    FORBID_TAGS: FORBIDDEN_TAGS,
    ADD_ATTR: ['target'],
    ALLOW_DATA_ATTR: false,
};

// `class` and `id` would let a sender use the app's own utility classes, for
// example to stretch a link over the whole page.
const MESSAGE_CONFIG = { ...BASE_CONFIG, FORBID_ATTR: ['class', 'id', 'name'] };

// Staff write knowledge base articles, which may be styled and embed videos.
const ARTICLE_CONFIG = {
    ...BASE_CONFIG,
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['target', 'allow', 'allowfullscreen', 'frameborder', 'referrerpolicy'],
};

// A backslash can spell any of these words as a CSS escape, a comment can split
// them.
const UNSAFE_STYLE = /\\|\/\*|url\(|image-set\(|expression\(|javascript:|position\s*:/i;

let purifier = null;

function isExternalEmbed(src) {
    try {
        const url = new URL(src || '', window.location.href);
        return url.protocol === 'https:' && url.origin !== window.location.origin;
    } catch {
        return false;
    }
}

function getPurifier() {
    if (purifier) return purifier;
    if (typeof window === 'undefined') return null;

    // A private instance, so these hooks don't affect a host app's DOMPurify.
    const instance = DOMPurify(window);
    // Unsupported environments get their input back unchanged from DOMPurify.
    if (!instance.isSupported) return null;

    instance.addHook('uponSanitizeElement', (node, data) => {
        if (data.tagName === 'iframe' && !isExternalEmbed(node.getAttribute?.('src'))) {
            node.remove();
        }
    });
    instance.addHook('afterSanitizeAttributes', (node) => {
        if (node.hasAttribute('style') && UNSAFE_STYLE.test(node.getAttribute('style'))) {
            node.removeAttribute('style');
        }
        if (node.hasAttribute('target')) {
            node.setAttribute('rel', 'noopener noreferrer');
        }
    });

    purifier = instance;
    return purifier;
}

function sanitize(html, config) {
    if (!html) return '';
    // Without a usable DOM nothing can be checked, so render nothing.
    return getPurifier()?.sanitize(String(html), config) ?? '';
}

/** Customer, guest, agent and email message bodies. */
export function sanitizeHtml(html) {
    return sanitize(html, MESSAGE_CONFIG);
}

/** Knowledge base articles: also keeps classes, ids and external https embeds. */
export function sanitizeArticleHtml(html) {
    return sanitize(html, ARTICLE_CONFIG);
}
