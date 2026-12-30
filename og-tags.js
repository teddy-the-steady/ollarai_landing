// Vite plugin: Open Graph / Twitter tags for every page that has none of its own (all but the landing page), from
// its <title>, description and language. A page without a description (/app/, /login/ ...) takes the landing page's.
// They are in the built HTML because link preview crawlers run no JavaScript.
import fs from 'fs';

const DOMAIN = 'https://ollarai.com';
const SITE_NAME = { ko: '올라AI', en: 'OllarAI', ja: 'OllarAI' };
const LOCALE = { ko: 'ko_KR', en: 'en_US', ja: 'ja_JP' };

const find = (html, pattern) => html.match(pattern)?.[1];

export default function ogTags(landingFile) {
    return {
        name: 'og-tags',
        transformIndexHtml(html, ctx) {
            if (html.includes('property="og:title"')) return;
            const landing = fs.readFileSync(landingFile, 'utf8');
            const lang = find(html, /<html lang="(\w+)"/) ?? 'ko';
            // The app is what "OllarAI" links lead to: previewed as the site, not as "OllarAI Beta"
            const title = ctx.path === '/app/index.html'
                ? find(landing, /<meta property="og:title"\s+content="([^"]*)"/)
                : find(html, /<title>([^<]*)<\/title>/);
            const description = find(html, /<meta name="description"\s+content="([^"]*)"/)
                ?? find(landing, /<meta property="og:description"\s+content="([^"]*)"/);
            const image = `${DOMAIN}/og/ollarai-og-2611b-${lang}.png`;
            const tags = [
                ['property', 'og:type', 'website'],
                ['property', 'og:site_name', SITE_NAME[lang]],
                ['property', 'og:title', title],
                ['property', 'og:description', description],
                ['property', 'og:image', image],
                ['property', 'og:image:type', 'image/png'],
                ['property', 'og:image:width', '1200'],
                ['property', 'og:image:height', '630'],
                ['property', 'og:locale', LOCALE[lang]],
                ['name', 'twitter:card', 'summary_large_image'],
                ['name', 'twitter:title', title],
                ['name', 'twitter:description', description],
                ['name', 'twitter:image', image],
            ].map(([kind, name, content]) => `    <meta ${kind}="${name}" content="${content}">`).join('\n');
            return html.replace('</head>', () => `${tags}\n</head>`);
        },
    };
}
