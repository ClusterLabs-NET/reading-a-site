/**
 * Translated pages: the home page, the six introduction parts, the three
 * chapter pages and the 21 sub-chapter pages, in Arabic, Chinese, German,
 * French, Spanish and Russian. Articles stay in English for now; translated
 * pages list them under their translated titles and link to the English text.
 *
 * Source text: src/i18n/pages/<lang>.md. Each page starts with a line
 * "@@ <page-id>" followed by its body in the same Markdown as content.md
 * (the "**Strap:**", "**Question:**" and "**Keywords:**" labels stay in English;
 * they are field names and are shown in the page's language).
 *
 * The pages are static HTML that reuse the reader's stylesheet and layout
 * (top bar, contents sidebar, "on this page" column), so switching language
 * keeps the same frame. Arabic pages are mirrored right to left.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { getBookDatabase } from '../lib/bookKnowledge.ts';
import { toPath } from '../src/routes.ts';

type DB = ReturnType<typeof getBookDatabase>;
type UI = Record<string, string>;

export const TRANSLATED_LANGS = ['ar', 'zh', 'de', 'fr', 'es', 'ru', 'it', 'el', 'hi', 'ja'] as const;
export type TLang = (typeof TRANSLATED_LANGS)[number];

/** Ids of every page that exists in all languages. */
export function translatedIds(db: DB): string[] {
  return [
    'home',
    ...db.introParts.map((p) => p.id),
    ...db.chapters.flatMap((c) => [c.id, ...c.subChapters.map((s) => s.id)]),
    ...INDEX_IDS,
  ];
}

/** The three index pages, translated in every language. */
export const INDEX_IDS = ['index-az', 'index-keywords', 'index-resources'];

/** Keyword translations: src/i18n/keywords.tsv, columns en ar zh de fr es ru it el hi ja. Missing cells fall back to English. */
function readKeywords(): Record<string, Record<string, string>> {
  const file = path.resolve('src/i18n/keywords.tsv');
  if (!fs.existsSync(file)) return {};
  const [head, ...rows] = fs.readFileSync(file, 'utf-8').split('\n').filter((l) => l.trim());
  const cols = head.split('\t');
  const out: Record<string, Record<string, string>> = {};
  for (const r of rows) {
    const cells = r.split('\t');
    out[cells[0].trim()] = Object.fromEntries(cols.slice(1).map((c, i) => [c.trim(), (cells[i + 1] || '').trim()]));
  }
  return out;
}

const COLLATION: Record<string, string> = { ar: 'ar', zh: 'zh-u-co-pinyin', de: 'de', fr: 'fr', es: 'es', ru: 'ru', it: 'it', el: 'el', hi: 'hi', ja: 'ja' };

/** Path of a page in a language ('en' = the English reader). */
export const langPath = (lang: string, id: string) => (lang === 'en' ? toPath(id) : `/${lang}${toPath(id)}`);

/** <link rel="alternate" hreflang> tags for a translated page id. */
export function hreflangLinks(siteUrl: string, id: string): string[] {
  return [
    `<link rel="alternate" hreflang="en" href="${siteUrl}${toPath(id)}" />`,
    ...TRANSLATED_LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${siteUrl}${langPath(l, id)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${siteUrl}${toPath(id)}" />`,
  ];
}

const esc = (s: string) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Inline Markdown: **bold** and *italic*. */
const inline = (s: string) =>
  esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');

function clip(text: string, max = 158): string {
  const t = String(text || '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut) + '…';
}

interface Parsed {
  strap?: string;
  question?: string;
  keywords?: string[];
  html: string;
  firstPara: string;
  headings: Array<{ id: string; title: string }>;
}

/** Render one page body (content.md dialect) to HTML. */
function renderBody(md: string): Parsed {
  const out: Parsed = { html: '', firstPara: '', headings: [] };
  const lines = md.split('\n');
  const html: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trimEnd();
    if (!line.trim()) { i++; continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^\*\*(Strap|Question|Keywords):\*\*\s*(.*)$/))) {
      if (m[1] === 'Strap') out.strap = m[2];
      if (m[1] === 'Question') out.question = m[2];
      if (m[1] === 'Keywords') out.keywords = m[2].split('·').map((k) => k.trim()).filter(Boolean);
      i++;
      continue;
    }
    if ((m = line.match(/^#{3,4}\s+(.*)$/))) {
      const id = `sec-${out.headings.length + 1}`;
      out.headings.push({ id, title: m[1] });
      html.push(`<h2 id="${id}">${inline(m[1])}</h2>`);
      i++;
      continue;
    }
    if ((m = line.match(/^!\[[^\]]*\]\(([^)]+)\)/))) {
      html.push(`<figure><img src="/${esc(m[1].replace(/^\//, ''))}" alt="" loading="lazy" /></figure>`);
      i++;
      continue;
    }
    if (line.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{3,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      html.push(
        `<div class="tablewrap"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead>` +
          `<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      );
      continue;
    }
    if (line.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith('- ')) items.push(lines[i++].slice(2));
      html.push(`<ul>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</ul>`);
      continue;
    }
    if (line.startsWith('> ')) { html.push(`<blockquote>${inline(line.slice(2))}</blockquote>`); i++; continue; }
    if (line.startsWith('~ ')) { html.push(`<p class="sig">${inline(line.slice(2))}</p>`); i++; continue; }
    if (!out.firstPara) out.firstPara = line;
    html.push(`<p>${inline(line)}</p>`);
    i++;
  }
  out.html = html.join('\n');
  return out;
}

/** Split src/i18n/pages/<lang>.md into { id: body }. */
function readSource(lang: string): Record<string, string> {
  const file = path.resolve('src/i18n/pages', `${lang}.md`);
  const text = fs.readFileSync(file, 'utf-8');
  const pages: Record<string, string> = {};
  for (const chunk of text.split(/^@@\s+/m).slice(1)) {
    const nl = chunk.indexOf('\n');
    pages[chunk.slice(0, nl).trim()] = chunk.slice(nl + 1).trim();
  }
  return pages;
}

/**
 * Additions to the reader's stylesheet: fonts per script, the language menu,
 * links in the "on this page" column, and a mirrored layout for Arabic.
 */
const EXTRA_CSS = `
html[lang=ar]{--display:"Noto Naskh Arabic","Source Serif 4",serif;--body:"Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif}
html[lang=ar] body{font-size:18px}
html[lang=zh]{--display:"Source Serif 4","Noto Serif SC","Songti SC",serif;--body:"Source Sans 3","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif}
html[lang=hi]{--display:"Noto Serif Devanagari","Source Serif 4",serif;--body:"Noto Sans Devanagari","Source Sans 3",sans-serif}
html[lang=hi] body{line-height:1.8}
html[lang=ja]{--display:"Source Serif 4","Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif;--body:"Source Sans 3","Hiragino Sans","Yu Gothic","Meiryo","Noto Sans JP",sans-serif}
html[lang=ar] .question,html[lang=zh] .question,html[lang=ja] .question,html[lang=hi] .question{font-style:normal}
.toc a{display:block;padding:4px 0;line-height:1.35}
.chips span{border:1px solid var(--rule);background:var(--panel);border-radius:999px;padding:2px 11px;font-size:14px}
.note{margin-top:40px;padding:12px 14px;background:var(--panel);border-radius:6px;font-size:14px;color:var(--muted)}
.en{font-size:13px;color:var(--muted)}
[dir=rtl] .side{border-right:0;border-left:1px solid var(--rule);padding:14px 14px 40px 10px}
[dir=rtl] .side summary,[dir=rtl] .side>details>summary{margin-left:0;margin-right:14px}
[dir=rtl] .side details details{margin-left:0;margin-right:10px}
[dir=rtl] .side .arts{margin:0 22px 6px 0;border-left:0;border-right:1px solid var(--rule);padding-left:0;padding-right:4px}
[dir=rtl] .side a[data-indent]{margin-left:0!important;margin-right:22px}
[dir=rtl] .toc{border-left:0;border-right:1px solid var(--rule);padding-left:0;padding-right:14px;justify-self:start}
[dir=rtl] .searchbox{margin-left:0;margin-right:auto}
[dir=rtl] ul{padding-left:0;padding-right:24px}
[dir=rtl] th,[dir=rtl] td{text-align:right}
[dir=rtl] blockquote{padding:4px 20px 4px 0;border-left:0;border-right:3px solid var(--rule)}
[dir=rtl] .sig{text-align:left}
[dir=rtl] .pager .next{text-align:left}
@media (max-width:1024px){[dir=rtl] .side{left:auto;right:0;transform:translateX(102%)}}
`;

export interface TranslatedPage {
  lang: TLang;
  id: string;
  html: string;
}

export function buildTranslatedPages(opts: {
  db: DB;
  siteUrl: string;
  titles: Record<string, string[]>;
  langNames: Record<string, string>;
  site: Record<'title' | 'subtitle' | 'description', Record<string, string>> & { keywords: Record<string, string[]> };
  /** The reader's built stylesheet tag(s), taken from dist/index.html. */
  stylesheet: string;
  gscToken?: string;
}): TranslatedPage[] {
  const { db, siteUrl, titles, langNames, site } = opts;
  const UIS = JSON.parse(fs.readFileSync(path.resolve('src/i18n/ui.json'), 'utf-8')) as Record<string, UI>;
  const ids = translatedIds(db);
  const pages: TranslatedPage[] = [];

  for (const lang of TRANSLATED_LANGS) {
    const li = TRANSLATED_LANGS.indexOf(lang);
    const ui = UIS[lang];
    const tt = (en: string) => titles[en]?.[li] || en;
    const src = readSource(lang);
    const missing = ids.filter((id) => id !== 'home' && !INDEX_IDS.includes(id) && !src[id]);
    if (missing.length) throw new Error(`src/i18n/pages/${lang}.md is missing: ${missing.join(', ')}`);
    const parsed: Record<string, Parsed> = Object.fromEntries(ids.filter((id) => id !== 'home' && !INDEX_IDS.includes(id)).map((id) => [id, renderBody(src[id])]));
    const bookTitle = site.title[lang];
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const a = (id: string, text: string, cls = '') => `<a href="${langPath(lang, id)}"${cls ? ` class="${cls}"` : ''}>${esc(text)}</a>`;
    const keywordsHtml = (kw?: string[]) =>
      kw?.length ? `<h2 id="sec-keywords">${esc(ui.keywords)}</h2><div class="chips">${kw.map((k) => `<span>${esc(k)}</span>`).join('')}</div>` : '';
    const pager = (items: Array<[string, string, string, string] | null>) =>
      `<nav class="pager">${items
        .map((x) => (x ? `<a class="${x[0]}" href="${langPath(lang, x[1])}"><small>${esc(x[2])}</small>${esc(x[3])}</a>` : '<span></span>'))
        .join('')}</nav>`;

    const infoBtn = `<button type="button" class="info-btn" aria-label="${esc(ui.about)}" title="${esc(ui.about)}">i</button>`;
    const infoModal =
      `<div class="info-modal-backdrop" id="info" hidden role="dialog" aria-modal="true" aria-labelledby="info-title"><div class="info-modal">` +
      `<div class="info-modal-header"><h3 id="info-title">${esc(ui.infoTitle)}</h3><button type="button" class="close-btn" aria-label="${esc(ui.close)}">✕</button></div>` +
      `<div class="info-modal-body">` +
      (['About', 'Purpose', 'Ongoing', 'Authorship'] as const)
        .map((k) => `<div class="subhead">${esc(ui['info' + k])}</div><p>${esc(ui['info' + k + 'Text'])}</p>`)
        .join('') +
      `</div><div class="info-modal-footer"><div style="display:flex;flex-wrap:wrap;gap:8px">` +
      `<a class="info-visit-btn" href="https://clusterlabs.net" target="_blank" rel="noopener">${esc(ui.visit)} ${dir === 'rtl' ? '←' : '→'}</a>` +
      `<a class="info-visit-btn" href="/api/" target="_blank" rel="noopener">${esc(ui.api)} ${dir === 'rtl' ? '←' : '→'}</a>` +
      `</div><p class="info-rights"><img class="info-logo logo-dark" src="/cluster-labs-logo.svg" alt="" /><span>© 2026 Cluster Labs</span></p></div></div></div>`;

    /** Contents sidebar, same structure as the reader's, with the current page open and highlighted. */
    const sidebar = (current: string) => {
      const on = (id: string) => (id === current ? 'on' : '');
      const inChapter = (c: DB['chapters'][number]) => c.id === current || c.subChapters.some((s) => s.id === current);
      return (
        `<nav class="side" aria-label="${esc(ui.contents)}">` +
        a('home', ui.home, `top ${on('home')}`) +
        `<details${current.startsWith('intro-') ? ' open' : ''}><summary>${esc(ui.introduction)}</summary><div class="arts">` +
        db.introParts.map((p) => a(p.id, tt(p.title), on(p.id))).join('') +
        `</div></details>` +
        `<div class="cap">${esc(ui.chapters)}</div>` +
        db.chapters
          .map(
            (c) =>
              `<details${inChapter(c) ? ' open' : ''}><summary>${esc(tt(c.title))}</summary>` +
              `<a href="${langPath(lang, c.id)}" class="${on(c.id)}" data-indent style="margin-left:22px">${esc(tt(c.title))}</a>` +
              c.subChapters
                .map(
                  (s) =>
                    `<details${s.id === current ? ' open' : ''}><summary>${esc(tt(s.title))} <span class="count">${s.articles.length}</span></summary><div class="arts">` +
                    a(s.id, tt(s.title), on(s.id)) +
                    s.articles.map((art) => `<a href="${toPath(art.id)}" hreflang="en">${esc(tt(art.title))}</a>`).join('') +
                    `</div></details>`
                )
                .join('') +
              `</details>`
          )
          .join('') +
        `<div class="cap">${esc(ui.indexes)}</div>` +
        a('index-az', ui.az, on('index-az')) +
        a('index-keywords', ui.kwIndex, on('index-keywords')) +
        a('index-resources', ui.resources, on('index-resources')) +
        `</nav>`
      );
    };

    const shell = (p: {
      id: string;
      title: string;
      h1: string;
      description: string;
      body: string;
      crumbs: Array<[string, string]>;
      keywords?: string[];
      toc: Array<{ id: string; title: string }>;
      schemaType: string;
    }) => {
      const url = `${siteUrl}${langPath(lang, p.id)}`;
      const ld = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': p.schemaType,
            '@id': `${url}#page`,
            url,
            name: p.title,
            headline: p.h1,
            description: p.description,
            inLanguage: lang,
            isPartOf: { '@id': `${siteUrl}/#book` },
            translationOfWork: { '@id': `${siteUrl}${toPath(p.id)}#page` },
            ...(p.keywords?.length ? { keywords: p.keywords.join(', ') } : {}),
          },
          ...(p.crumbs.length
            ? [{
                '@type': 'BreadcrumbList',
                itemListElement: [...p.crumbs, [p.id, p.h1]].map(([cid, name], i) => ({
                  '@type': 'ListItem',
                  position: i + 1,
                  name,
                  item: `${siteUrl}${langPath(lang, cid)}`,
                })),
              }]
            : []),
        ],
      };
      const langMenu =
        `<select class="langsel" aria-label="${esc(ui.languages)}" onchange="location.href=this.value">` +
        ['en', ...TRANSLATED_LANGS]
          .map((l) => `<option value="${langPath(l, p.id)}" lang="${l}"${l === lang ? ' selected' : ''}>${esc(langNames[l])}</option>`)
          .join('') +
        `</select>`;
      const crumbs = p.crumbs.length
        ? `<div class="crumbs">${p.crumbs.map(([cid, name]) => a(cid, name)).join('<span>›</span>')}</div>`
        : '';
      const hasToc = p.toc.length > 0;
      return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}" />
${p.keywords?.length ? `<meta name="keywords" content="${esc(p.keywords.slice(0, 40).join(', '))}" />\n` : ''}<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />
<meta name="theme-color" content="#fcfcfd" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#12171c" media="(prefers-color-scheme: dark)" />
<link rel="canonical" href="${url}" />
${hreflangLinks(siteUrl, p.id).join('\n')}
<meta property="og:type" content="${p.schemaType === 'WebSite' ? 'website' : 'article'}" />
<meta property="og:site_name" content="${esc(bookTitle)} | Cluster Labs" />
<meta property="og:locale" content="${{ ar: 'ar_AR', zh: 'zh_CN', de: 'de_DE', fr: 'fr_FR', es: 'es_ES', ru: 'ru_RU', it: 'it_IT', el: 'el_GR', hi: 'hi_IN', ja: 'ja_JP' }[lang]}" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${siteUrl}/three-systems-diagram.png" />
<meta name="twitter:card" content="summary_large_image" />
${opts.gscToken ? `<meta name="google-site-verification" content="${esc(opts.gscToken)}" />\n` : ''}<link rel="icon" type="image/png" href="/favicon.png?v=2" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2" />
<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:ital,wght@0,400;0,600;1,400;1,600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap${lang === 'ar' ? '&family=Noto+Naskh+Arabic:wght@400;600' : lang === 'hi' ? '&family=Noto+Sans+Devanagari:wght@400;600&family=Noto+Serif+Devanagari:wght@600' : ''}" rel="stylesheet" />
${opts.stylesheet}
<style>${EXTRA_CSS.replace(/\n/g, '')}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body${p.id === 'home' ? ' class="is-home"' : ''}>
<header class="bar">
<div class="bar-mobile-top"><a class="mobile-logo-link" href="https://clusterlabs.net" target="_blank" rel="noopener"><img class="logo-dark" alt="Cluster Labs" src="/cluster-labs-logo.svg" /></a><span class="mobile-top-actions">${langMenu}${infoBtn}</span></div>
<div class="bar-second-row">
<div class="bar-main-row">
<button class="menu" type="button" aria-label="${esc(ui.contents)}" onclick="document.body.classList.toggle('nav-open')"><span class="menu-icon" aria-hidden="true"><span></span><span></span><span></span></span></button>
<div class="brand"><a class="desktop-logo-link desktop-only" href="https://clusterlabs.net" target="_blank" rel="noopener"><img class="logo-dark" alt="Cluster Labs" src="/cluster-labs-logo.svg" /></a><span class="sep desktop-sep desktop-only"></span><a class="name" href="${langPath(lang, 'home')}">${esc(bookTitle)}</a></div>
</div>
<form class="searchbox" role="search" action="/search/" method="get"><input type="search" name="q" placeholder="${esc(ui.search)}" aria-label="${esc(ui.search)}" /></form>
<div class="bar-actions desktop-actions">${langMenu}${infoBtn}</div>
</div>
</header>
<div class="scrim" onclick="document.body.classList.remove('nav-open')"></div>
<div class="shell">
${sidebar(p.id)}
<div class="content${hasToc ? ' has-toc' : ''}">
<div class="col"><main>
${crumbs}
${p.body}
<p class="note">${esc(ui.machineNote)} <a href="${toPath(p.id)}" hreflang="en" lang="en">${esc(ui.readInEnglish)}</a></p>
<footer class="foot">
<p class="rights">© 2026 Cluster Labs. ${esc(ui.rights.replace(/^©\s*Cluster Labs[.。]?\s*/, ''))}</p>
<p class="names">${['en', ...TRANSLATED_LANGS].filter((l) => l !== lang).map((l) => `<a href="${langPath(l, p.id)}" hreflang="${l}" lang="${l}"${l === 'ar' ? ' dir="rtl"' : ''}>${esc(site.title[l])}</a>`).join('')}</p>
<p>${lang === 'zh' || lang === 'ja' ? `${esc(bookTitle)}：${esc(site.subtitle[lang])}。${esc(ui.draft)}<a href="${langPath(lang, 'intro-about-this-book')}">${esc(ui.howMade)}</a>。` : `${esc(bookTitle)}: ${esc(site.subtitle[lang])}. ${esc(ui.draft)} <a href="${langPath(lang, 'intro-about-this-book')}">${esc(ui.howMade)}</a>.`}</p>
<p class="links">${a('home', ui.home)}${a('intro-foreword', ui.introduction)}<a href="${toPath('index-az')}" hreflang="en">${esc(ui.az)} <span class="en">(${esc(ui.inEnglish)})</span></a><a href="${toPath('index-keywords')}" hreflang="en">${esc(ui.kwIndex)} <span class="en">(${esc(ui.inEnglish)})</span></a><a href="${toPath('index-resources')}" hreflang="en">${esc(ui.resources)} <span class="en">(${esc(ui.inEnglish)})</span></a></p>
</footer>
</main></div>
${hasToc ? `<aside class="toc" aria-label="${esc(ui.onThisPage)}"><div class="cap">${esc(ui.onThisPage)}</div>${p.toc.map((h) => `<a href="#${h.id}">${esc(h.title)}</a>`).join('')}</aside>` : ''}
</div>
</div>
${infoModal}
<script>(function(){var m=document.getElementById('info');function o(){m.hidden=false;document.body.style.overflow='hidden';}function c(){m.hidden=true;document.body.style.overflow='';}document.querySelectorAll('.info-btn').forEach(function(b){b.addEventListener('click',o);});m.addEventListener('click',function(e){if(e.target===m||e.target.closest('.close-btn'))c();});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!m.hidden)c();});})();</script>
</body>
</html>
`;
    };

    const homeCrumb: [string, string] = ['home', bookTitle];

    // Home: title page, then the three systems as cards, like the reader's home.
    pages.push({
      lang,
      id: 'home',
      html: shell({
        id: 'home',
        title: `${bookTitle} | ${site.subtitle[lang]}`,
        h1: bookTitle,
        description: site.description[lang],
        keywords: site.keywords[lang],
        crumbs: [],
        toc: [],
        schemaType: 'WebSite',
        body:
          `<section class="hero"><h1>${esc(bookTitle)}</h1><p class="eyebrow">Cluster Labs</p>` +
          `<img class="diagram" alt="${esc(tt('The Three Systems'))}" src="/three-systems-diagram.png" />` +
          `<p class="sub">${esc(site.subtitle[lang])}</p><p class="by">${esc(ui.byline)}</p>` +
          `<p class="blurb">${esc(site.description[lang])}</p></section>` +
          `<div class="systems">` +
          db.chapters
            .map(
              (c) =>
                `<a class="sys" href="${langPath(lang, c.id)}"><h3>${esc(tt(c.title))}</h3>` +
                `<p>${esc(parsed[c.id].strap || '')}</p>` +
                `<span class="meta"><span>${c.subChapters.length} · ${c.articlesCount}</span><span aria-hidden="true">${dir === 'rtl' ? '←' : '→'}</span></span></a>`
            )
            .join('') +
          `</div>`,
      }),
    });

    // Introduction parts
    db.introParts.forEach((p, idx) => {
      const pr = parsed[p.id];
      const h1 = tt(p.title);
      const prev = db.introParts[idx - 1];
      const next = db.introParts[idx + 1] ? db.introParts[idx + 1] : null;
      pages.push({
        lang,
        id: p.id,
        html: shell({
          id: p.id,
          title: `${h1} — ${bookTitle}`,
          h1,
          description: clip(pr.firstPara),
          crumbs: [homeCrumb],
          toc: pr.headings,
          schemaType: 'WebPage',
          body:
            `<h1>${esc(h1)}</h1>\n<div class="foreword">${pr.html}</div>` +
            pager([
              prev ? ['prev', prev.id, '←', tt(prev.title)] : null,
              ['up', 'home', '↑', bookTitle],
              next ? ['next', next.id, '→', tt(next.title)] : ['next', db.chapters[0].id, '→', tt(db.chapters[0].title)],
            ]),
        }),
      });
    });

    // Chapters and sub-chapters
    db.chapters.forEach((c, ci) => {
      const pc = parsed[c.id];
      const ch = tt(c.title);
      pages.push({
        lang,
        id: c.id,
        html: shell({
          id: c.id,
          title: `${ch} — ${bookTitle}`,
          h1: ch,
          description: clip(pc.strap || pc.firstPara),
          keywords: pc.keywords,
          crumbs: [homeCrumb],
          toc: [...pc.headings, { id: 'sec-subs', title: ui.subChapters }, ...(pc.keywords?.length ? [{ id: 'sec-keywords', title: ui.keywords }] : [])],
          schemaType: 'CollectionPage',
          body:
            `<h1>${esc(ch)}</h1>` +
            (pc.strap ? `<p class="lead">${esc(pc.strap)}</p>` : '') +
            `\n${pc.html}` +
            `<h2 id="sec-subs">${esc(ui.subChapters)}</h2>` +
            c.subChapters
              .map((s) => `<p class="sublist"><b>${a(s.id, tt(s.title))}</b>${parsed[s.id].question ? ` — ${esc(parsed[s.id].question!)}` : ''}</p>`)
              .join('') +
            keywordsHtml(pc.keywords) +
            pager([
              db.chapters[ci - 1] ? ['prev', db.chapters[ci - 1].id, '←', tt(db.chapters[ci - 1].title)] : null,
              ['up', 'home', '↑', bookTitle],
              ['next', c.subChapters[0].id, '→', tt(c.subChapters[0].title)],
            ]),
        }),
      });
      c.subChapters.forEach((s, si) => {
        const ps = parsed[s.id];
        const sh = tt(s.title);
        const nextSub = c.subChapters[si + 1] || (db.chapters[ci + 1] ? null : undefined);
        const nextItem: [string, string, string, string] | null = c.subChapters[si + 1]
          ? ['next', c.subChapters[si + 1].id, '→', tt(c.subChapters[si + 1].title)]
          : db.chapters[ci + 1]
            ? ['next', db.chapters[ci + 1].id, '→', tt(db.chapters[ci + 1].title)]
            : null;
        void nextSub;
        pages.push({
          lang,
          id: s.id,
          html: shell({
            id: s.id,
            title: `${sh} — ${ch} — ${bookTitle}`,
            h1: sh,
            description: clip(`${ps.question ? ps.question + ' ' : ''}${ps.firstPara}`),
            keywords: ps.keywords,
            crumbs: [homeCrumb, [c.id, ch]],
            toc: [...ps.headings, { id: 'sec-articles', title: ui.articles }, ...(ps.keywords?.length ? [{ id: 'sec-keywords', title: ui.keywords }] : [])],
            schemaType: 'CollectionPage',
            body:
              `<h1>${esc(sh)}</h1>` +
              (ps.question ? `<p class="question">${esc(ps.question)}</p>` : '') +
              `\n${ps.html}` +
              `<h2 id="sec-articles">${esc(ui.articles)}</h2><p class="en">${esc(ui.articlesInEnglish)}</p><ul>` +
              s.articles
                .map((art) => {
                  const t = titles[art.title]?.[li];
                  return `<li><a href="${toPath(art.id)}" hreflang="en">${esc(t || art.title)}</a>${t ? ` <span class="en" lang="en" dir="ltr">(${esc(art.title)})</span>` : ''}</li>`;
                })
                .join('') +
              `</ul>` +
              keywordsHtml(ps.keywords) +
              pager([
                c.subChapters[si - 1] ? ['prev', c.subChapters[si - 1].id, '←', tt(c.subChapters[si - 1].title)] : null,
                ['up', c.id, '↑', ch],
                nextItem,
              ]),
          }),
        });
      });
    });

    // ---- Indexes
    const coll = new Intl.Collator(COLLATION[lang], { sensitivity: 'base', numeric: true });
    const initial = (t: string) => {
      if (lang === 'zh' || lang === 'ja') return '';
      const ch = t.trim().charAt(0);
      return /[0-9]/.test(ch) ? '#' : ch.toLocaleUpperCase(lang);
    };
    /** Group [sortKey, html] items by initial letter, with a letter bar on top. */
    const grouped = (items: Array<[string, string]>, idPrefix: string) => {
      items.sort((x, y) => coll.compare(x[0], y[0]));
      if (lang === 'zh' || lang === 'ja') return `<ul>${items.map(([, h]) => `<li>${h}</li>`).join('')}</ul>`;
      const groups: Array<[string, string[]]> = [];
      for (const [k, h] of items) {
        const L = initial(k);
        if (!groups.length || coll.compare(groups[groups.length - 1][0], L) !== 0) groups.push([L, []]);
        groups[groups.length - 1][1].push(h);
      }
      return (
        `<p class="letters-bar">${groups.map(([L], i) => `<a href="#${idPrefix}-${i}">${esc(L)}</a>`).join(' ')}</p>` +
        groups.map(([L, hs], i) => `<h2 id="${idPrefix}-${i}">${esc(L)}</h2><ul>${hs.map((h) => `<li>${h}</li>`).join('')}</ul>`).join('')
      );
    };
    const sep = lang === 'ar' ? '، ' : lang === 'zh' || lang === 'ja' ? '、' : ', ';
    const artLink = (id: string, enTitle: string) => {
      const t = titles[enTitle]?.[li];
      return `<a href="${toPath(id)}" hreflang="en">${esc(t || enTitle)}</a>`;
    };

    // Articles A to Z: translated titles, each with its English title and sub-chapter.
    const subOf: Record<string, string> = {};
    for (const c of db.chapters) for (const s of c.subChapters) for (const art of s.articles) subOf[art.id] = tt(s.title);
    pages.push({
      lang,
      id: 'index-az',
      html: shell({
        id: 'index-az',
        title: `${ui.az} — ${bookTitle}`,
        h1: ui.az,
        description: clip(`${ui.az}: ${db.articles.length} — ${db.articles.slice(0, 12).map((x) => tt(x.title)).join(', ')}…`),
        crumbs: [homeCrumb],
        toc: [],
        schemaType: 'CollectionPage',
        body:
          `<h1>${esc(ui.az)}</h1><p class="en">${esc(ui.articlesInEnglish)}</p>` +
          grouped(
            db.articles.map((x) => [
              tt(x.title),
              `${artLink(x.id, x.title)} <span class="en" lang="en" dir="ltr">(${esc(x.title)})</span> <span class="en">· ${esc(subOf[x.id] || '')}</span>`,
            ]),
            'az'
          ),
      }),
    });

    // Keywords: translated term, then the articles that use it.
    const KW = readKeywords();
    const kwT = (term: string) => KW[term]?.[lang] || term;
    pages.push({
      lang,
      id: 'index-keywords',
      html: shell({
        id: 'index-keywords',
        title: `${ui.kwIndex} — ${bookTitle}`,
        h1: ui.kwIndex,
        description: clip(`${ui.kwIndex}: ${db.keywordsIndex.slice(0, 20).map((k) => kwT(k.term)).join(', ')}…`),
        keywords: db.keywordsIndex.slice(0, 40).map((k) => kwT(k.term)),
        crumbs: [homeCrumb],
        toc: [],
        schemaType: 'CollectionPage',
        body:
          `<h1>${esc(ui.kwIndex)}</h1><p class="en">${esc(ui.kwNote)}</p>` +
          grouped(
            db.keywordsIndex.map((k) => {
              const t = kwT(k.term);
              return [
                t,
                `<span class="kw"><b>${esc(t)}</b>${t !== k.term ? ` <span class="en" lang="en" dir="ltr">(${esc(k.term)})</span>` : ''}: ` +
                  k.articles.map((x) => artLink(x.id, x.title)).join(sep) +
                  `</span>`,
              ];
            }),
            'kw'
          ),
      }),
    });

    // Resources: the references stay in their original language; the frame and the article links are translated.
    pages.push({
      lang,
      id: 'index-resources',
      html: shell({
        id: 'index-resources',
        title: `${ui.resources} — ${bookTitle}`,
        h1: ui.resources,
        description: clip(`${ui.resources}: ${ui.refsNote}`),
        crumbs: [homeCrumb],
        toc: [
          { id: 'sec-gen-refs', title: ui.generalRefs },
          { id: 'sec-works-cited', title: ui.worksCited },
        ],
        schemaType: 'CollectionPage',
        body:
          `<h1>${esc(ui.resources)}</h1><p class="en">${esc(ui.refsNote)}</p>` +
          `<h2 id="sec-gen-refs">${esc(ui.generalRefs)}</h2><ul dir="ltr" lang="en">${db.generalReferences.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` +
          `<h2 id="sec-works-cited">${esc(ui.worksCited)}</h2><ul>` +
          db.citedWorks
            .map((w) => `<li><span lang="en" dir="ltr">${esc(w.text)}</span> <span class="en">— ${esc(ui.citedIn)}</span> ${w.articles.map((x) => artLink(x.id, x.title)).join(sep)}</li>`)
            .join('') +
          `</ul>`,
      }),
    });
  }
  return pages;
}
