/**
 * Post-build step: runs after `vite build` and turns dist/ into a complete
 * static site that any static host (GitHub Pages) can serve.
 *
 *  1. Checks that the browser parser and the API parser read content.md the
 *     same way (same ids, same order). The build fails if they drift apart.
 *  2. Pre-renders every page (home, introduction, chapters, sub-chapters,
 *     articles, indexes) as its own index.html with its own title, description
 *     and canonical URL, and the page text inside it, so search engines and
 *     link previews see real content.
 *  3. Writes the read-only API as static JSON/Markdown files under dist/api/.
 *  4. Writes sitemap.xml, robots.txt, llms.txt and 404.html.
 *
 * Usage: tsx scripts/build-static.ts   (SITE_URL env var overrides the domain)
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  getBookDatabase,
  buildLLMInstructionsPayload,
  type Block,
  type Section,
  type ServerArticle,
} from '../lib/bookKnowledge.ts';
import { parseContent } from '../src/parser.ts';
import { toPath } from '../src/routes.ts';
import { buildTranslatedPages, hreflangLinks, translatedIds, langPath, TRANSLATED_LANGS } from './translated-pages.ts';

// Page titles and site-wide phrases in Arabic, Chinese, German, French,
// Spanish and Russian (src/i18n/titles.json), for multilingual search.
const I18N = JSON.parse(fs.readFileSync(path.resolve('src/i18n/titles.json'), 'utf-8')) as {
  langs: string[];
  langNames: Record<string, string>;
  site: Record<'title' | 'subtitle' | 'description', Record<string, string>> & { keywords: Record<string, string[]> };
  titles: Record<string, string[]>;
};
const ALL_LANGS = ['en', ...I18N.langs];
/** Translations of an English title, as [lang, text] pairs. */
const translationsOf = (title: string): Array<[string, string]> =>
  (I18N.titles[title] || []).map((t, i) => [I18N.langs[i], t] as [string, string]);

const SITE_URL = (process.env.SITE_URL || 'https://readingasite.clusterlabs.net').replace(/\/+$/, '');
const DIST = path.resolve('dist');
const db = getBookDatabase();
const TRANSLATED = new Set(translatedIds(db));

// ---------------------------------------------------------------- helpers
const esc = (s: string) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function write(rel: string, data: unknown) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
}

function clip(text: string, max = 158): string {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

function firstParagraph(blocks: Block[]): string {
  const p = blocks.find((b) => b.type === 'p') as { text: string } | undefined;
  return p ? p.text : '';
}

// ------------------------------------------------- 1. parser parity check
{
  const client = parseContent(fs.readFileSync(path.resolve('public', 'content.md'), 'utf-8'));
  const pairs: Array<[string, string[], string[]]> = [
    ['introduction parts', client.introParts.map((p) => p.id), db.introParts.map((p) => p.id)],
    ['chapters', client.chapters.map((c) => c.id), db.chapters.map((c) => c.id)],
    ['sub-chapters', client.subChapters.map((s) => s.id), db.subChapters.map((s) => s.id)],
    ['articles', client.articles.map((a) => a.id), db.articles.map((a) => a.id)],
  ];
  for (const [label, a, b] of pairs) {
    if (a.join('|') !== b.join('|')) {
      const onlyA = a.filter((x) => !b.includes(x)).slice(0, 5);
      const onlyB = b.filter((x) => !a.includes(x)).slice(0, 5);
      throw new Error(
        `Parser drift in ${label}: site has ${a.length}, API has ${b.length}. ` +
          `Only in site: ${onlyA.join(', ') || '-'}; only in API: ${onlyB.join(', ') || '-'}`
      );
    }
  }
  console.log(
    `✓ parsers agree: ${db.counts.introParts} intro parts, ${db.counts.chapters} chapters, ` +
      `${db.counts.subChapters} sub-chapters, ${db.counts.articles} articles`
  );
}

// ------------------------------------------------------ 2. pre-rendering
function renderBlocks(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'p':
          return `<p>${esc(b.text)}</p>`;
        case 'h3':
          return `<h4>${esc(b.text)}</h4>`;
        case 'quote':
          return `<blockquote>${esc(b.text)}</blockquote>`;
        case 'sig':
          return `<p class="sig">${esc(b.text)}</p>`;
        case 'list':
          return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
        case 'diagram':
          return `<img src="/${esc(b.src.replace(/^\//, ''))}" alt="The three systems: human, built and natural" />`;
        case 'table':
          return (
            `<table><thead><tr>${b.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>` +
            `<tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
          );
        default:
          return '';
      }
    })
    .join('\n');
}

function renderSections(sections: Section[]): string {
  return sections
    .map((s) => `<section><h3>${esc(s.title)}</h3>\n${renderBlocks(s.blocks)}</section>`)
    .join('\n');
}

const link = (id: string, text: string) => `<a href="${toPath(id)}">${esc(text)}</a>`;

interface Page {
  id: string;
  title: string;
  description: string;
  body: string;
  type?: 'website' | 'article';
  priority: string;
  /** Page-specific keywords (article search terms, chapter/sub-chapter keywords). */
  keywords?: string[];
  /** Ancestors for the breadcrumb, nearest last (page itself excluded). */
  crumbs?: Array<{ id: string; name: string }>;
  /** schema.org type for this page's structured data. */
  schemaType?: 'Article' | 'CollectionPage' | 'WebPage';
  /** Raw Markdown alternate for LLMs. */
  markdownUrl?: string;
  /** English title used to look up translations. */
  baseTitle?: string;
}

const BOOK_TITLE = 'Reading a Site';
const pages: Page[] = [];

pages.push({
  id: 'home',
  title: `${BOOK_TITLE} | ${db.meta.subtitle}`,
  description:
    'An open-access reference for understanding human, built and natural systems before intervening in a place. ' +
    `${db.counts.articles} articles across ${db.counts.subChapters} sub-chapters.`,
  priority: '1.0',
  schemaType: 'WebPage',
  body:
    `<h1>${esc(BOOK_TITLE)}</h1><p>${esc(db.meta.subtitle)}</p>` +
    `<h2>Introduction</h2><ul>${db.introParts.map((p) => `<li>${link(p.id, p.title)}</li>`).join('')}</ul>` +
    db.chapters
      .map(
        (c) =>
          `<h2>${link(c.id, c.title)}</h2><p>${esc(c.strap)}</p><ul>` +
          c.subChapters.map((s) => `<li>${link(s.id, s.title)}</li>`).join('') +
          `</ul>`
      )
      .join(''),
});

for (const p of db.introParts) {
  pages.push({
    id: p.id,
    title: `${p.title} — ${BOOK_TITLE}`,
    description: clip(firstParagraph(p.blocks)),
    priority: '0.8',
    crumbs: [{ id: 'home', name: BOOK_TITLE }],
    schemaType: 'WebPage',
    baseTitle: p.title,
    body: `<h1>${esc(p.title)}</h1>\n${renderBlocks(p.blocks)}`,
  });
}

for (const c of db.chapters) {
  pages.push({
    id: c.id,
    title: `${c.title} — ${BOOK_TITLE}`,
    description: clip(c.strap || firstParagraph(c.sections[0]?.blocks || [])),
    priority: '0.9',
    keywords: c.keywords,
    crumbs: [{ id: 'home', name: BOOK_TITLE }],
    schemaType: 'CollectionPage',
    baseTitle: c.title,
    body:
      `<h1>${esc(c.title)}</h1><p>${esc(c.strap)}</p>\n${renderSections(c.sections)}` +
      `<h2>Sub-chapters</h2><ul>${c.subChapters.map((s) => `<li>${link(s.id, s.title)}</li>`).join('')}</ul>`,
  });
  for (const s of c.subChapters) {
    pages.push({
      id: s.id,
      title: `${s.title} — ${c.title} — ${BOOK_TITLE}`,
      // The question alone ("Who is here?") is too thin for search results: add the introduction.
      description: clip([s.question, firstParagraph(s.sections[0]?.blocks || [])].filter(Boolean).join(' ')),
      priority: '0.8',
      keywords: s.keywords,
      crumbs: [{ id: 'home', name: BOOK_TITLE }, { id: c.id, name: c.title }],
      schemaType: 'CollectionPage',
      baseTitle: s.title,
      body:
        `<nav>${link(c.id, c.title)}</nav><h1>${esc(s.title)}</h1><p><em>${esc(s.question)}</em></p>\n` +
        renderSections(s.sections) +
        `<h2>Articles</h2><ul>${s.articles.map((a) => `<li>${link(a.id, a.title)}</li>`).join('')}</ul>`,
    });
  }
}

for (const a of db.articles) {
  pages.push({
    id: a.id,
    type: 'article',
    title: `${a.title} — ${BOOK_TITLE}`,
    description: clip(a.lead || a.question),
    priority: '0.7',
    keywords: a.terms,
    crumbs: [
      { id: 'home', name: BOOK_TITLE },
      { id: a.chapterId, name: a.chapterTitle },
      { id: a.subChapterId, name: a.subChapterTitle },
    ],
    schemaType: 'Article',
    markdownUrl: `/api/articles/${a.id}.md`,
    baseTitle: a.title,
    body:
      `<nav>${link(a.chapterId, a.chapterTitle)} › ${link(a.subChapterId, a.subChapterTitle)}</nav>` +
      `<article><h1>${esc(a.title)}</h1>` +
      (a.question ? `<p><em>${esc(a.question)}</em></p>` : '') +
      (a.lead ? `<p>${esc(a.lead)}</p>` : '') +
      `\n${renderSections(a.sections)}</article>`,
  });
}

const sortedArticles = [...db.articles].sort((x, y) => x.title.localeCompare(y.title));
pages.push({
  id: 'index-az',
  title: `Articles, A to Z — ${BOOK_TITLE}`,
  description: `Alphabetical list of all ${db.counts.articles} articles in ${BOOK_TITLE}.`,
  priority: '0.6',
  body: `<h1>Articles, A to Z</h1><ul>${sortedArticles.map((a) => `<li>${link(a.id, a.title)}</li>`).join('')}</ul>`,
});
pages.push({
  id: 'index-keywords',
  title: `Keywords Index — ${BOOK_TITLE}`,
  description: `Index of ${db.counts.keywords} keywords used across ${BOOK_TITLE}.`,
  priority: '0.5',
  body:
    `<h1>Keywords Index</h1><ul>` +
    db.keywordsIndex
      .map((k) => `<li>${esc(k.term)}: ${k.articles.map((a) => link(a.id, a.title)).join(', ')}</li>`)
      .join('') +
    `</ul>`,
});
pages.push({
  id: 'index-resources',
  title: `Resources & Works Cited — ${BOOK_TITLE}`,
  description: `General references and ${db.counts.citedWorks} works cited across ${BOOK_TITLE}.`,
  priority: '0.5',
  body:
    `<h1>Resources</h1><h2>General references</h2><ul>${db.generalReferences.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` +
    `<h2>Works cited</h2><ul>${db.citedWorks.map((w) => `<li>${esc(w.text)}</li>`).join('')}</ul>`,
});
pages.push({
  id: 'search-results',
  title: `Search — ${BOOK_TITLE}`,
  description: `Search the ${db.counts.articles} articles of ${BOOK_TITLE}.`,
  priority: '0.1',
  body: `<h1>Search</h1>`,
});

const template = fs
  .readFileSync(path.join(DIST, 'index.html'), 'utf-8')
  // Structured data ids/urls point at the real site.
  .replace(/https:\/\/clusterlabs\.net\/#/g, `${SITE_URL}/#`)
  .replace(/"url": "https:\/\/clusterlabs\.net\/?"(?=[^}]*"Book")/g, `"url": "${SITE_URL}/"`);

if (!template.includes('<div id="root"></div>')) {
  throw new Error('dist/index.html has no empty <div id="root"></div> to pre-render into.');
}

const GSC_TOKEN = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();
const BOOK_ID = `${SITE_URL}/#book`;

/** schema.org JSON-LD for one page: the page itself plus its breadcrumb. */
function structuredData(p: Page, url: string): object | null {
  if (!p.schemaType) return null;
  const graph: object[] = [];
  const common = {
    '@id': `${url}#page`,
    url,
    name: p.title,
    headline: p.title.split(' — ')[0],
    description: p.description,
    inLanguage: 'en',
    isPartOf: { '@id': BOOK_ID },
    ...(p.keywords && p.keywords.length ? { keywords: p.keywords.join(', ') } : {}),
    ...(p.baseTitle && I18N.titles[p.baseTitle]
      ? { alternateName: translationsOf(p.baseTitle).map(([l, t]) => ({ '@language': l, '@value': t })) }
      : {}),
  };
  if (p.schemaType === 'Article') {
    graph.push({
      '@type': 'Article',
      ...common,
      author: { '@type': 'Person', name: db.meta.author },
      publisher: { '@type': 'Organization', name: db.meta.publisher, url: 'https://clusterlabs.net' },
      image: `${SITE_URL}/three-systems-diagram.png`,
      dateModified: new Date().toISOString().slice(0, 10),
      about: (p.crumbs || []).slice(1).map((c) => ({ '@type': 'Thing', name: c.name })),
      ...(p.markdownUrl ? { encoding: { '@type': 'MediaObject', encodingFormat: 'text/markdown', contentUrl: `${SITE_URL}${p.markdownUrl}` } } : {}),
    });
  } else {
    graph.push({ '@type': p.schemaType, ...common });
  }
  if (p.id === 'home') {
    graph.push({
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: BOOK_TITLE,
      alternateName: I18N.langs.map((l) => ({ '@language': l, '@value': I18N.site.title[l] })),
      description: I18N.langs.map((l) => ({ '@language': l, '@value': I18N.site.description[l] })).concat([{ '@language': 'en', '@value': I18N.site.description.en }]),
      keywords: ALL_LANGS.flatMap((l) => I18N.site.keywords[l] || []).join(', '),
      availableLanguage: ALL_LANGS,
      publisher: { '@type': 'Organization', name: db.meta.publisher, url: 'https://clusterlabs.net' },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_URL}/search/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
  }
  if (p.crumbs && p.crumbs.length) {
    const items = [...p.crumbs, { id: p.id, name: p.title.split(' — ')[0] }];
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: items.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: `${SITE_URL}${toPath(c.id)}`,
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

function renderPage(p: Page): string {
  const url = `${SITE_URL}${toPath(p.id)}`;
  const t = esc(p.title);
  const d = esc(p.description);
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${t}</title>`)
    .replace(/(<meta\s+name="title"\s+content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta\s+property="og:type"\s+content=")[^"]*(")/, `$1${p.type || 'website'}$2`)
    .replace(/(<meta\s+property="og:image"\s+content=")\/?([^"]*")/, `$1${SITE_URL}/$2`)
    .replace(/(<meta\s+name="twitter:image"\s+content=")\/?([^"]*")/, `$1${SITE_URL}/$2`);
  // multi-line meta tags (content on the next line)
  html = html
    .replace(/(name="description"\s*\n\s*content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(property="og:description"\s*\n\s*content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(name="twitter:description"\s*\n\s*content=")[^"]*(")/, `$1${d}$2`);
  const kwAll = [
    ...(p.keywords || []).slice(0, 20),
    ...(p.baseTitle ? [p.baseTitle, ...translationsOf(p.baseTitle).map(([, t]) => t)] : []),
  ];
  if (kwAll.length) {
    const kw = esc([...new Set(kwAll.map((k) => k.trim()).filter(Boolean))].slice(0, 60).join(', '));
    html = html.replace(/(name="keywords"\s*\n?\s*content=")[^"]*(")/, `$1${kw}$2`);
  }
  const head: string[] = [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:url" content="${url}" />`,
  ];
  if (TRANSLATED.has(p.id)) head.push(...hreflangLinks(SITE_URL, p.id));
  if (p.markdownUrl) {
    head.push(`<link rel="alternate" type="text/markdown" href="${p.markdownUrl}" title="This article as Markdown (for LLMs)" />`);
  }
  if (GSC_TOKEN) head.push(`<meta name="google-site-verification" content="${esc(GSC_TOKEN)}" />`);
  const ld = structuredData(p, url);
  if (ld) head.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`);
  html = html.replace('</head>', `    ${head.join('\n    ')}\n  </head>`);
  html = html.replace(
    '<div id="root"></div>',
    `<div id="root"><main class="prerendered">\n${p.body}\n</main></div>`
  );
  return html;
}

function otherLanguagesHtml(title: string, id: string): string {
  const tr = translationsOf(title);
  const linked = TRANSLATED.has(id);
  if (!tr.length) return '';
  return (
    `<aside class="other-langs"><span class="other-langs-label">In other languages</span><ul>` +
    tr
      .map(([l, t]) => `<li lang="${l}"${l === 'ar' ? ' dir="rtl"' : ''}><span class="other-langs-name">${esc(I18N.langNames[l])}</span> ${linked ? `<a href="${langPath(l, id)}" hreflang="${l}">${esc(t)}</a>` : `<span>${esc(t)}</span>`}</li>`)
      .join('') +
    `</ul></aside>`
  );
}
for (const p of pages) if (p.baseTitle) p.body += otherLanguagesHtml(p.baseTitle, p.id);

// Home page: the book's title, subtitle, description and key phrases in all seven languages.
{
  const home = pages.find((p) => p.id === 'home')!;
  home.keywords = ALL_LANGS.flatMap((l) => I18N.site.keywords[l] || []);
  home.body +=
    `<section class="other-langs"><span class="other-langs-label">In other languages</span>` +
    I18N.langs
      .map((l) => `<p lang="${l}"${l === 'ar' ? ' dir="rtl"' : ''}><strong><a href="/${l}/" hreflang="${l}">${esc(I18N.site.title[l])}</a></strong> — ${esc(I18N.site.subtitle[l])}. ${esc(I18N.site.description[l])}</p>`)
      .join('') +
    `</section>`;
}

for (const p of pages) {
  const rel = toPath(p.id).replace(/^\//, '') + 'index.html';
  write(rel, renderPage(p));
}
// Unknown paths: GitHub Pages serves 404.html; the app shows its own not-found page.
write(
  '404.html',
  template.replace(/<title>[\s\S]*?<\/title>/, `<title>Page not found — ${BOOK_TITLE}</title>`).replace(
    '</head>',
    '    <meta name="robots" content="noindex" />\n  </head>'
  )
);
console.log(`✓ pre-rendered ${pages.length} pages`);

// Translated pages: /ar/, /zh/, /de/, /fr/, /es/, /ru/ (home, introduction, chapters, sub-chapters).
const translatedPages = buildTranslatedPages({
  db,
  siteUrl: SITE_URL,
  titles: I18N.titles,
  langNames: I18N.langNames,
  site: I18N.site,
  gscToken: GSC_TOKEN,
  // Same stylesheet as the reader, so translated pages share its layout.
  stylesheet: (template.match(/<link rel="stylesheet"[^>]*href="\/assets\/[^"]+\.css"[^>]*>/g) || []).join('\n'),
});
for (const tp of translatedPages) write(langPath(tp.lang, tp.id).replace(/^\//, '') + 'index.html', tp.html);
console.log(`✓ translated ${translatedPages.length} pages into ${TRANSLATED_LANGS.length} languages`);

// ------------------------------------------------------ 3. static API
const summarize = (a: ServerArticle, withDiagnostics = false) => ({
  id: a.id,
  slug: a.slug,
  title: a.title,
  chapterId: a.chapterId,
  chapterTitle: a.chapterTitle,
  subChapterId: a.subChapterId,
  subChapterTitle: a.subChapterTitle,
  question: a.question,
  lead: a.lead,
  terms: a.terms,
  titleTranslations: Object.fromEntries(translationsOf(a.title)),
  url: `${SITE_URL}${a.url}`,
  apiUrl: `${SITE_URL}${a.apiUrl}`,
  markdownUrl: `${SITE_URL}/api/articles/${a.id}.md`,
  ...(withDiagnostics ? { diagnostics: a.diagnostics } : {}),
});

const builtAt = new Date().toISOString();
write('api/health.json', {
  status: 'ok',
  service: 'reading-a-site-knowledge-api',
  hosting: 'static',
  meta: db.meta,
  counts: db.counts,
  builtAt,
});

const llm = buildLLMInstructionsPayload(db, SITE_URL);
write('api/llm-instructions.json', llm);
write('api/llm-instructions.md', llm.markdownGuide);

write('api/framework.json', {
  meta: db.meta,
  counts: db.counts,
  introduction: db.introParts.map((p) => ({ id: p.id, slug: p.slug, title: p.title, partNum: p.partNum, url: `${SITE_URL}${toPath(p.id)}`, blocks: p.blocks })),
  taxonomy: db.chapters.map((c) => ({
    id: c.id,
    slug: c.slug,
    chapterNum: c.chapterNum,
    title: c.title,
    strap: c.strap,
    keywords: c.keywords,
    articlesCount: c.articlesCount,
    url: `${SITE_URL}${toPath(c.id)}`,
    subChapters: c.subChapters.map((s) => ({
      id: s.id,
      slug: s.slug,
      subChapterNum: s.subChapterNum,
      title: s.title,
      question: s.question,
      keywords: s.keywords,
      articlesCount: s.articles.length,
      url: `${SITE_URL}${toPath(s.id)}`,
      articles: s.articles.map((a) => ({ id: a.id, title: a.title, question: a.question, apiUrl: `${SITE_URL}${a.apiUrl}` })),
    })),
  })),
});

write('api/chapters.json', {
  count: db.chapters.length,
  chapters: db.chapters.map((c) => ({
    id: c.id,
    slug: c.slug,
    chapterNum: c.chapterNum,
    title: c.title,
    strap: c.strap,
    keywords: c.keywords,
    articlesCount: c.articlesCount,
    apiUrl: `${SITE_URL}/api/chapters/${c.id}.json`,
    subChapters: c.subChapters.map((s) => ({ id: s.id, title: s.title, question: s.question, articlesCount: s.articles.length })),
  })),
});
for (const c of db.chapters) {
  write(`api/chapters/${c.id}.json`, {
    id: c.id,
    slug: c.slug,
    chapterNum: c.chapterNum,
    title: c.title,
    strap: c.strap,
    keywords: c.keywords,
    articlesCount: c.articlesCount,
    url: `${SITE_URL}${toPath(c.id)}`,
    sections: c.sections,
    subChapters: c.subChapters.map((s) => ({
      id: s.id,
      title: s.title,
      question: s.question,
      keywords: s.keywords,
      apiUrl: `${SITE_URL}/api/subchapters/${s.id}.json`,
      articles: s.articles.map((a) => summarize(a)),
    })),
  });
}

write('api/subchapters.json', {
  count: db.subChapters.length,
  subChapters: db.subChapters.map((s) => ({
    id: s.id,
    slug: s.slug,
    title: s.title,
    chapterId: s.chapterId,
    chapterTitle: s.chapterTitle,
    subChapterNum: s.subChapterNum,
    question: s.question,
    keywords: s.keywords,
    articlesCount: s.articles.length,
    apiUrl: `${SITE_URL}/api/subchapters/${s.id}.json`,
  })),
});
for (const s of db.subChapters) {
  write(`api/subchapters/${s.id}.json`, {
    id: s.id,
    slug: s.slug,
    title: s.title,
    chapterId: s.chapterId,
    chapterTitle: s.chapterTitle,
    subChapterNum: s.subChapterNum,
    totalInChapter: s.totalInChapter,
    question: s.question,
    keywords: s.keywords,
    url: `${SITE_URL}${toPath(s.id)}`,
    sections: s.sections,
    articles: s.articles.map((a) => summarize(a)),
  });
}

write('api/articles.json', { total: db.articles.length, articles: db.articles.map((a) => summarize(a)) });
for (const a of db.articles) {
  const { searchTitle, searchTerms, searchLeadAndQuestion, searchBody, ...rest } = a;
  write(`api/articles/${a.id}.json`, { ...rest, titleTranslations: Object.fromEntries(translationsOf(a.title)), url: `${SITE_URL}${a.url}`, apiUrl: `${SITE_URL}${a.apiUrl}` });
  write(`api/articles/${a.id}.md`, a.rawMarkdown);
}

write('api/search-index.json', {
  note: 'Lightweight index for client-side search. Rank locally, then fetch apiUrl for the full article.',
  count: db.articles.length,
  articles: db.articles.map((a) => ({
    id: a.id,
    title: a.title,
    chapterTitle: a.chapterTitle,
    subChapterTitle: a.subChapterTitle,
    question: a.question,
    lead: a.lead,
    terms: a.terms,
    titleTranslations: Object.fromEntries(translationsOf(a.title)),
    apiUrl: `${SITE_URL}${a.apiUrl}`,
  })),
});
write('api/keywords.json', { count: db.keywordsIndex.length, keywords: db.keywordsIndex });
write('api/references.json', {
  generalReferencesCount: db.generalReferences.length,
  citedWorksCount: db.citedWorks.length,
  generalReferences: db.generalReferences,
  citedWorks: db.citedWorks,
});
write('api/database.json', {
  meta: db.meta,
  builtAt,
  counts: db.counts,
  introParts: db.introParts.map((p) => ({ id: p.id, slug: p.slug, title: p.title, partNum: p.partNum })),
  chapters: db.chapters.map((c) => ({
    id: c.id,
    title: c.title,
    strap: c.strap,
    keywords: c.keywords,
    subChapters: c.subChapters.map((s) => ({ id: s.id, title: s.title, question: s.question, keywords: s.keywords })),
  })),
  articles: db.articles.map((a) => summarize(a, true)),
  keywordsIndex: db.keywordsIndex,
  generalReferences: db.generalReferences,
  citedWorks: db.citedWorks,
});

// OpenAPI 3.1 description of the static endpoints
const getOp = (summary: string, description = '') => ({
  get: { summary, description, responses: { '200': { description: 'OK' } } },
});
const idParam = [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }];
write('api/openapi.json', {
  openapi: '3.1.0',
  info: {
    title: 'Reading a Site — Knowledge API',
    version: '2.0.0',
    description:
      'Read-only, static JSON and Markdown files generated from the book at build time. No key, CORS open, GET only. ' +
      'For search, download /api/search-index.json and rank locally.',
  },
  servers: [{ url: SITE_URL }],
  paths: {
    '/api/health.json': getOp('Build status and counts'),
    '/api/llm-instructions.json': getOp('Methodology and system prompt for LLM agents'),
    '/api/llm-instructions.md': getOp('Same instructions as Markdown'),
    '/api/framework.json': getOp('Full taxonomy: introduction, chapters, sub-chapters, articles'),
    '/api/search-index.json': getOp('Lightweight index of all articles for client-side search'),
    '/api/chapters.json': getOp('List chapters'),
    '/api/chapters/{id}.json': { ...getOp('One chapter with its sections and articles'), parameters: idParam },
    '/api/subchapters.json': getOp('List sub-chapters'),
    '/api/subchapters/{id}.json': { ...getOp('One sub-chapter with its sections and articles'), parameters: idParam },
    '/api/articles.json': getOp('List all articles (summaries)'),
    '/api/articles/{id}.json': { ...getOp('One article with full diagnostics and sections'), parameters: idParam },
    '/api/articles/{id}.md': { ...getOp('One article as raw Markdown'), parameters: idParam },
    '/api/keywords.json': getOp('Keywords index'),
    '/api/references.json': getOp('General references and works cited'),
    '/api/database.json': getOp('Everything in one file, for RAG ingestion or caching'),
  },
});

// Human-readable guide at /api/
const endpointRows: Array<[string, string]> = [
  ['/api/llm-instructions.json', 'Methodology and system prompt for LLM agents (also <a href="/api/llm-instructions.md">as Markdown</a>)'],
  ['/api/search-index.json', 'Lightweight index of every article, for searching on your side'],
  ['/api/framework.json', 'Full taxonomy: introduction, chapters, sub-chapters, articles'],
  ['/api/articles.json', 'All articles (summaries)'],
  ['/api/articles/a-surface-water-and-runoff.json', 'One article with full diagnostics (swap the id; add <code>.md</code> instead of <code>.json</code> for Markdown)'],
  ['/api/chapters.json', 'Chapters'],
  ['/api/subchapters.json', 'Sub-chapters'],
  ['/api/keywords.json', 'Keywords index'],
  ['/api/references.json', 'General references and works cited'],
  ['/api/database.json', 'Everything in one file'],
  ['/api/openapi.json', 'OpenAPI 3.1 description, for importing as tools'],
  ['/api/health.json', 'Build status and counts'],
];
const guide = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>API — ${BOOK_TITLE}</title><link rel="icon" type="image/png" href="/favicon.png?v=2" />
<link rel="canonical" href="${SITE_URL}/api/" />
<style>
body{font:16px/1.6 "Source Sans 3",system-ui,sans-serif;max-width:860px;margin:40px auto;padding:0 20px;color:#1d2329}
h1,h2{font-family:"Source Serif 4",Georgia,serif;font-weight:600}h1{margin-bottom:0}
table{border-collapse:collapse;width:100%;margin:16px 0}td{border-top:1px solid #e3e6ea;padding:8px 10px;vertical-align:top}
code{font-size:14px;background:#f3f4f6;padding:1px 5px;border-radius:3px}pre{background:#f6f7f8;padding:14px;overflow:auto;font-size:13px;border-radius:4px}
a{color:#2457a6}.muted{color:#5b6670}
</style></head><body>
<p><a href="/">← ${BOOK_TITLE}</a></p>
<h1>Knowledge API</h1>
<p class="muted">${esc(db.meta.publisher)} · ${db.counts.articles} articles · ${db.counts.subChapters} sub-chapters · built ${builtAt.slice(0, 10)}</p>
<p>The API is a set of static JSON and Markdown files generated from the book every time it is published. There is no key and no rate limit, every response allows cross-origin requests, and everything is a plain <code>GET</code>.</p>
<h2>Endpoints</h2>
<table>${endpointRows.map(([p, d]) => `<tr><td><a href="${p}"><code>${p}</code></a></td><td>${d}</td></tr>`).join('')}</table>
<h2>Example</h2>
<pre>const index = await fetch("${SITE_URL}/api/search-index.json").then(r =&gt; r.json());
const hits = index.articles.filter(a =&gt;
  (a.title + " " + a.terms.join(" ")).toLowerCase().includes("runoff"));
const article = await fetch(hits[0].apiUrl).then(r =&gt; r.json());
console.log(article.diagnostics.quantitiesAndIndicators);</pre>
<h2>For LLM agents</h2>
<p>Load <a href="/api/llm-instructions.md"><code>/api/llm-instructions.md</code></a> as context, or point the agent at <a href="/llms.txt"><code>/llms.txt</code></a>.</p>
</body></html>`;
write('api/index.html', guide);
write('api/guide/index.html', guide);
console.log(`✓ wrote static API (${db.articles.length * 2 + db.chapters.length + db.subChapters.length + 12} files)`);

// ---------------------------------------- 4. sitemap, robots, llms.txt
const today = builtAt.slice(0, 10);
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    pages
      .filter((p) => p.id !== 'search-results')
      .flatMap((p) => {
        if (!TRANSLATED.has(p.id)) {
          return [`  <url><loc>${SITE_URL}${toPath(p.id)}</loc><lastmod>${today}</lastmod><priority>${p.priority}</priority></url>`];
        }
        // Every language version lists all its alternates, itself included.
        const alts =
          ['en', ...TRANSLATED_LANGS].map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}${langPath(l, p.id)}"/>`).join('') +
          `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}${toPath(p.id)}"/>`;
        return ['en', ...TRANSLATED_LANGS].map(
          (l) => `  <url><loc>${SITE_URL}${langPath(l, p.id)}</loc><lastmod>${today}</lastmod><priority>${p.priority}</priority>${alts}</url>`
        );
      })
      .join('\n') +
    `\n</urlset>\n`
);
// Search engines and AI crawlers are all welcome: the book is open access.
const AI_AGENTS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User',
  'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai',
  'Google-Extended', 'Googlebot', 'Bingbot', 'Applebot', 'Applebot-Extended',
  'PerplexityBot', 'Perplexity-User', 'CCBot', 'cohere-ai', 'Meta-ExternalAgent',
  'DuckAssistBot', 'Amazonbot', 'YouBot',
];
write(
  'robots.txt',
  `# ${BOOK_TITLE} — open-access reference. Search engines and AI agents are welcome.\n` +
    `# Machine-readable summary: ${SITE_URL}/llms.txt  ·  full text: ${SITE_URL}/llms-full.txt\n\n` +
    `User-agent: *\nAllow: /\n\n` +
    AI_AGENTS.map((a) => `User-agent: ${a}\nAllow: /`).join('\n\n') +
    `\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
);

// Full text for LLMs (llmstxt.org convention): every article as Markdown, in book order.
write(
  'llms-full.txt',
  `# ${BOOK_TITLE} | ${db.meta.subtitle}\n\n` +
    `> Full text of the open-access reference "${BOOK_TITLE}" by ${db.meta.author}, ${db.meta.publisher} (${db.meta.year}). ` +
    `${db.counts.articles} articles across the human, built and natural systems. Each article's page: ${SITE_URL}/articles/<slug>/\n\n` +
    db.articles
      .map((a) => `---\n\nSource: ${SITE_URL}${a.url}\nChapter: ${a.chapterTitle} › ${a.subChapterTitle}\nTitle in other languages: ${translationsOf(a.title).map(([l, t]) => `${l}: ${t}`).join(' | ')}\n\n${a.rawMarkdown.trim()}\n`)
      .join('\n')
);

write(
  'llms.txt',
  `# ${BOOK_TITLE} | ${db.meta.subtitle}

> ${BOOK_TITLE} is an open-access reference for understanding spatial contexts across three overlapping systems: human, built and natural. Compiled and edited by ${db.meta.author}, published by ${db.meta.publisher} (${db.meta.year}).

It holds ${db.counts.introParts} introduction parts, ${db.counts.chapters} chapters, ${db.counts.subChapters} sub-chapters and ${db.counts.articles} articles. Each article covers what the subject is, the six questions (what, why, how, who, when, where), what to look at and map, how to read it, quantities and indicators, scales, kinds of data source, patterns and pitfalls, and further reading.

## In other languages
The home page, introduction, chapters and sub-chapters are translated; articles are in English.
${I18N.langs.map((l) => `- [${I18N.langNames[l]}: ${I18N.site.title[l]}](${SITE_URL}/${l}/) — ${I18N.site.subtitle[l]}. ${I18N.site.description[l]}`).join('\n')}

Search phrases this reference answers, by language:
${ALL_LANGS.map((l) => `- ${I18N.langNames[l]}: ${(I18N.site.keywords[l] || []).join(', ')}`).join('\n')}

## Machine-readable
- [Full text](${SITE_URL}/llms-full.txt): every article as Markdown in one file
- [LLM instructions (Markdown)](${SITE_URL}/api/llm-instructions.md): methodology and system prompt
- [Search index](${SITE_URL}/api/search-index.json): every article with title, question, lead and terms
- [Full database](${SITE_URL}/api/database.json): all articles with diagnostics in one file
- [OpenAPI](${SITE_URL}/api/openapi.json) and [API guide](${SITE_URL}/api/)
- Any article as Markdown: ${SITE_URL}/api/articles/<id>.md

## Introduction
${db.introParts.map((p) => `- [${p.title}](${SITE_URL}${toPath(p.id)})`).join('\n')}

## Chapters
${db.chapters
  .map(
    (c) =>
      `- [${c.title}](${SITE_URL}${toPath(c.id)}): ${c.strap} (${translationsOf(c.title).map(([, t]) => t).join(' · ')})\n` +
      c.subChapters.map((s) => `  - [${s.title}](${SITE_URL}${toPath(s.id)}) (${translationsOf(s.title).map(([, t]) => t).join(' · ')})`).join('\n')
  )
  .join('\n')}

## Indexes
- [Articles A to Z](${SITE_URL}/index/articles/)
- [Keywords](${SITE_URL}/index/keywords/)
- [Resources](${SITE_URL}/index/resources/)
`
);
console.log(`✓ sitemap (${pages.length - 1 + translatedPages.length} URLs), robots.txt, llms.txt, llms-full.txt${GSC_TOKEN ? ', Search Console tag' : ''}`);
