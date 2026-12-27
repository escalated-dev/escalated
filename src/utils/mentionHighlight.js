const MENTION = /@\{([^}]+)\}/g;

/**
 * Replace @{Name} patterns in text with styled mention badges.
 *
 * Only text nodes are touched. Replacing in the HTML string would also match
 * inside attribute values, where the badge's quotes end the attribute and undo
 * the sanitizing that ran before.
 *
 * @param {string} html - Sanitized HTML or text content
 * @param {boolean} dark - Whether dark mode is active
 * @returns {string} HTML with mentions wrapped in styled spans
 */
export function highlightMentions(html, dark = false) {
    if (!html) return '';
    if (!html.includes('@{')) return html;

    const pillClass = dark
        ? 'inline-flex items-center rounded-full bg-cyan-500/15 px-1.5 py-0.5 text-xs font-medium text-cyan-400 ring-1 ring-cyan-500/20'
        : 'inline-flex items-center rounded-full bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-blue-200';

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const walker = doc.createTreeWalker(doc.body, window.NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    for (const node of textNodes) {
        const text = node.data;
        const parts = [];
        let end = 0;
        for (const match of text.matchAll(MENTION)) {
            const pill = doc.createElement('span');
            pill.className = pillClass;
            pill.textContent = `@${match[1]}`;
            parts.push(doc.createTextNode(text.slice(end, match.index)), pill);
            end = match.index + match[0].length;
        }
        if (parts.length) node.replaceWith(...parts, doc.createTextNode(text.slice(end)));
    }

    return doc.body.innerHTML;
}
