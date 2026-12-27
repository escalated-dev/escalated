// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { highlightMentions } from '../../src/utils/mentionHighlight';
import { sanitizeArticleHtml, sanitizeHtml } from '../../src/utils/sanitizeHtml';

function parse(html) {
    return new DOMParser().parseFromString(html, 'text/html').body;
}

describe('sanitizeHtml', () => {
    it.each([
        [
            'an animated link',
            '<svg><a><animate attributeName="href" values="javascript:alert(1)"/><text>x</text></a></svg>',
        ],
        ['a set link', '<svg><a><set attributeName="href" to="javascript:alert(1)"/><text>x</text></a></svg>'],
        ['a use reference', '<svg><use href="data:image/svg+xml,x#y"/></svg>'],
        ['MathML', '<math><mtext><mglyph><style><img src onerror=alert(1)></style></mglyph></mtext></math>'],
        ['a frame', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
        ['a form', '<form action="https://example.com"><input name="password"><button>Go</button></form>'],
    ])('drops %s', (_, html) => {
        const body = parse(sanitizeHtml(`<p>before</p>${html}`));

        expect([...body.querySelectorAll('*')].filter((el) => el.tagName !== 'P' && el.tagName !== 'IMG')).toEqual([]);
        expect(body.innerHTML).not.toMatch(/javascript:|onerror|srcdoc/);
        expect(body.textContent).toContain('before');
    });

    it.each(['javascript:alert(1)', ' java\nscript:alert(1)', 'vbscript:x', 'data:text/html,x'])(
        'drops a %j link target',
        (href) => {
            const link = document.createElement('a');
            link.setAttribute('href', href);
            link.textContent = 'x';

            expect(sanitizeHtml(link.outerHTML)).toBe('<a>x</a>');
        },
    );

    it('drops attributes that could cover or restyle the page', () => {
        expect(
            sanitizeHtml('<a href="https://example.com" class="fixed inset-0" id="app" style="position:fixed">x</a>'),
        ).toBe('<a href="https://example.com">x</a>');
        expect(sanitizeHtml('<p style="background:u\\72l(//example.com)">x</p>')).toBe('<p>x</p>');
    });

    it('keeps ordinary email formatting', () => {
        const html =
            '<p style="color: red;">Hi <strong>there</strong><br><img src="data:image/png;base64,AAAA" alt="logo"></p>' +
            '<table><tbody><tr><td>1</td></tr></tbody></table><blockquote>quoted</blockquote>';

        expect(sanitizeHtml(html)).toBe(html);
    });

    it('keeps links that open in a new tab, without access to the opener', () => {
        const link = parse(sanitizeHtml('<a href="https://example.com" target="_blank">x</a>')).querySelector('a');

        expect(link.target).toBe('_blank');
        expect(link.rel).toBe('noopener noreferrer');
    });

    it('returns an empty string for an empty body', () => {
        expect(sanitizeHtml(null)).toBe('');
        expect(sanitizeHtml('')).toBe('');
    });
});

describe('sanitizeArticleHtml', () => {
    it('keeps classes and external https embeds', () => {
        const body = parse(
            sanitizeArticleHtml(
                '<p class="lead">x</p><iframe src="https://video.example/embed/1" allowfullscreen></iframe>',
            ),
        );

        expect(body.querySelector('p').className).toBe('lead');
        expect(body.querySelector('iframe').getAttribute('src')).toBe('https://video.example/embed/1');
    });

    it('keeps heading ids, so links within an article work', () => {
        const html = '<a href="#setup">Setup</a><h2 id="setup">Setup</h2>';

        expect(sanitizeArticleHtml(html)).toBe(html);
    });

    it.each(['/same-origin', 'javascript:alert(1)', 'http://video.example', 'data:text/html,x', ''])(
        'drops an embed of %j',
        (src) => {
            expect(sanitizeArticleHtml(`<iframe src="${src}"></iframe>`)).toBe('');
        },
    );

    it('drops scripts, handlers and inline frame documents', () => {
        const html = sanitizeArticleHtml(
            '<script>alert(1)</script><img src="x" onerror="alert(1)"><iframe src="https://video.example" srcdoc="x"></iframe>',
        );

        expect(html).not.toMatch(/script|onerror|srcdoc/);
    });
});

describe('highlightMentions', () => {
    it('badges a mention in text', () => {
        const pill = parse(highlightMentions('<p>Hi @{Ann &amp; Bob}, thanks</p>')).querySelector('span');

        expect(pill.textContent).toBe('@Ann & Bob');
        expect(pill.className).toContain('rounded-full');
    });

    it('leaves attribute values alone', () => {
        const title = '@{x}<img src=x onerror=alert(1)>';
        const link = document.createElement('a');
        link.title = title;
        link.textContent = 'x';

        const body = parse(highlightMentions(sanitizeHtml(link.outerHTML)));

        expect(body.querySelector('img')).toBeNull();
        expect(body.querySelector('a').title).toBe(title);
    });

    it('does not turn a mention name into markup', () => {
        const body = parse(highlightMentions('@{&lt;img src=x onerror=alert(1)&gt;}'));

        expect(body.querySelector('img')).toBeNull();
        expect(body.textContent).toBe('@<img src=x onerror=alert(1)>');
    });
});
