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
 * The pages are plain static HTML (no reader script), so they load fast and
 * search engines index exactly what a reader sees.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { getBookDatabase } from '../lib/bookKnowledge.ts';
import { toPath } from '../src/routes.ts';

type DB = ReturnType<typeof getBookDatabase>;
type UI = Record<string, string>;

export const TRANSLATED_LANGS = ['ar', 'zh', 'de', 'fr', 'es', 'ru'] as const;
export type TLang = (typeof TRANSLATED_LANGS)[number];

/** Ids of every page that exists in all languages. */
export function translatedIds(db: DB): string[] {
  return [
    'home',
    ...db.introParts.map((p) => p.id),
    ...db.chapters.flatMap((c) => [c.id, ...c.subChapters.map((s) => s.id)]),
  ];
}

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
}

/** Render one page body (content.md dialect) to HTML. */
function renderBody(md: string, ui: UI): Parsed {
  const out: Parsed = { html: '', firstPara: '' };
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
    if ((m = line.match(/^#{3,4}\s+(.*)$/))) { html.push(`<h2>${inline(m[1])}</h2>`); i++; continue; }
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
        `<div class="table"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead>` +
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
  if (out.keywords?.length) {
    html.push(`<h2>${esc(ui.keywords)}</h2><p class="keywords">${out.keywords.map(esc).join(' · ')}</p>`);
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

const CSS = `
:root{--paper:#fcfcfd;--panel:#f2f4f7;--ink:#1b232b;--muted:#5a6672;--rule:#d7dce3;--link:#1a5876;
--display:"Source Serif 4",Georgia,"Times New Roman",serif;--body:"Source Sans 3","Segoe UI",system-ui,-apple-system,Arial,sans-serif}
@media (prefers-color-scheme:dark){:root{--paper:#12171c;--panel:#1a2129;--ink:#e3e8ed;--muted:#97a4b0;--rule:#2b353f;--link:#86c5e0;color-scheme:dark}}
[lang=ar]{--display:"Noto Naskh Arabic","Source Serif 4",serif;--body:"Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif}
[lang=zh]{--display:"Source Serif 4","Noto Serif SC","Songti SC",serif;--body:"Source Sans 3","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--body);font-size:17px;line-height:1.7}
[lang=ar] body{font-size:18px;line-height:1.9}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
.bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:10px 24px;background:var(--paper);border-bottom:1px solid var(--rule)}
.brand{display:flex;align-items:center;gap:12px;color:var(--ink)}.brand img{height:32px;width:auto}
.brand .sep{width:1px;height:22px;background:var(--rule)}
.brand .name{font-family:var(--display);font-weight:600;font-size:19px}
.langs{margin-inline-start:auto;display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14px}
.langs a[aria-current]{color:var(--ink);font-weight:600}
.wrap{max-width:780px;margin:0 auto;padding:28px 24px 64px}
.crumbs{font-size:14px;color:var(--muted);margin-bottom:10px}.crumbs a{color:var(--muted)}
h1{font-family:var(--display);font-weight:600;font-size:36px;line-height:1.25;margin:0 0 10px}
h2{font-family:var(--display);font-weight:600;font-size:22px;margin:36px 0 10px;padding-bottom:4px;border-bottom:1px solid var(--rule)}
h3{font-family:var(--display);font-weight:600;font-size:19px;margin:24px 0 6px}
.lead{font-size:19px;color:var(--muted)}.question{font-size:19px;font-style:italic;color:var(--muted)}
[lang=ar] .question,[lang=zh] .question{font-style:normal}
.keywords{font-size:15px;color:var(--muted)}
blockquote{margin:20px 0;padding:4px 18px;border-inline-start:3px solid var(--rule);color:var(--muted);font-style:italic}
.sig{margin:2px 0;color:var(--muted);font-style:italic}
.table{overflow-x:auto;margin:16px 0}table{border-collapse:collapse;width:100%;font-size:15px}
th,td{border:1px solid var(--rule);padding:7px 10px;text-align:start;vertical-align:top}th{background:var(--panel);font-weight:600}
figure{margin:20px 0}figure img{max-width:100%;height:auto}
ul.toc{padding-inline-start:20px}ul.toc li{margin:4px 0}
.en{font-size:13px;color:var(--muted)}
.note{margin-top:40px;padding:12px 14px;background:var(--panel);border-radius:6px;font-size:14px;color:var(--muted)}
footer{border-top:1px solid var(--rule);padding:18px 24px;font-size:13.5px;color:var(--muted);text-align:center}
@media (max-width:640px){h1{font-size:28px}.wrap{padding:20px 16px 48px}.bar{padding:10px 16px}.langs{margin-inline-start:0;width:100%}}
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
    const missing = ids.filter((id) => id !== 'home' && !src[id]);
    if (missing.length) throw new Error(`src/i18n/pages/${lang}.md is missing: ${missing.join(', ')}`);
    const parsed: Record<string, Parsed> = Object.fromEntries(ids.filter((id) => id !== 'home').map((id) => [id, renderBody(src[id], ui)]));
    const bookTitle = site.title[lang];
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const a = (id: string, text: string) => `<a href="${langPath(lang, id)}">${esc(text)}</a>`;

    const shell = (p: {
      id: string;
      title: string;
      h1: string;
      description: string;
      body: string;
      crumbs: Array<[string, string]>;
      keywords?: string[];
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
      const switcher =
        `<nav class="langs" aria-label="${esc(ui.languages)}">` +
        ['en', ...TRANSLATED_LANGS]
          .map((l) => `<a href="${langPath(l, p.id)}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ''}>${esc(langNames[l])}</a>`)
          .join('') +
        `</nav>`;
      const crumbs = p.crumbs.length
        ? `<nav class="crumbs">${p.crumbs.map(([cid, name]) => a(cid, name)).join(' › ')}</nav>`
        : '';
      return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}" />
${p.keywords?.length ? `<meta name="keywords" content="${esc(p.keywords.slice(0, 40).join(', '))}" />\n` : ''}<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />
<link rel="canonical" href="${url}" />
${hreflangLinks(siteUrl, p.id).join('\n')}
<meta property="og:type" content="${p.schemaType === 'WebSite' ? 'website' : 'article'}" />
<meta property="og:site_name" content="${esc(bookTitle)} | Cluster Labs" />
<meta property="og:locale" content="${{ ar: 'ar_AR', zh: 'zh_CN', de: 'de_DE', fr: 'fr_FR', es: 'es_ES', ru: 'ru_RU' }[lang]}" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${siteUrl}/three-systems-diagram.png" />
<meta name="twitter:card" content="summary_large_image" />
${opts.gscToken ? `<meta name="google-site-verification" content="${esc(opts.gscToken)}" />\n` : ''}<link rel="icon" type="image/png" href="/favicon.png?v=2" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2" />
<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:ital,wght@0,400;0,600;1,400&family=Source+Serif+4:opsz,wght@8..60,600${lang === 'ar' ? '&family=Noto+Naskh+Arabic:wght@400;600' : ''}&display=swap" rel="stylesheet" />
<style>${CSS.replace(/\n/g, '')}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<header class="bar"><a class="brand" href="${langPath(lang, 'home')}"><img src="/cluster-labs-logo.png" alt="Cluster Labs" /><span class="sep"></span><span class="name">${esc(bookTitle)}</span></a>${switcher}</header>
<main class="wrap">
${crumbs}
${p.body}
<p class="note">${esc(ui.machineNote)} <a href="${toPath(p.id)}" hreflang="en" lang="en">${esc(ui.readInEnglish)}</a></p>
</main>
<footer>${esc(ui.rights)}</footer>
</body>
</html>
`;
    };

    const homeCrumb: [string, string] = ['home', bookTitle];

    // Home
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
        schemaType: 'WebSite',
        body:
          `<h1>${esc(bookTitle)}</h1><p class="lead">${esc(site.subtitle[lang])}</p>` +
          `<p>${esc(ui.byline)}</p><p>${esc(site.description[lang])}</p>` +
          `<figure><img src="/three-systems-diagram.png" alt="${esc(tt('The Three Systems'))}" /></figure>` +
          `<h2>${esc(ui.introduction)}</h2><ul class="toc">${db.introParts.map((p) => `<li>${a(p.id, tt(p.title))}</li>`).join('')}</ul>` +
          db.chapters
            .map(
              (c) =>
                `<h2>${a(c.id, tt(c.title))}</h2>` +
                (parsed[c.id].strap ? `<p>${esc(parsed[c.id].strap!)}</p>` : '') +
                `<ul class="toc">${c.subChapters.map((s) => `<li>${a(s.id, tt(s.title))}</li>`).join('')}</ul>`
            )
            .join(''),
      }),
    });

    // Introduction parts
    for (const p of db.introParts) {
      const pr = parsed[p.id];
      const h1 = tt(p.title);
      pages.push({
        lang,
        id: p.id,
        html: shell({
          id: p.id,
          title: `${h1} — ${bookTitle}`,
          h1,
          description: clip(pr.firstPara),
          crumbs: [homeCrumb, ['intro-foreword', ui.introduction]].filter(([cid]) => cid !== p.id) as Array<[string, string]>,
          schemaType: 'WebPage',
          body:
            `<h1>${esc(h1)}</h1>\n${pr.html}` +
            `<h2>${esc(ui.introduction)}</h2><ul class="toc">${db.introParts
              .map((q) => `<li>${q.id === p.id ? `<strong>${esc(tt(q.title))}</strong>` : a(q.id, tt(q.title))}</li>`)
              .join('')}</ul>`,
        }),
      });
    }

    // Chapters and sub-chapters
    for (const c of db.chapters) {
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
          schemaType: 'CollectionPage',
          body:
            `<h1>${esc(ch)}</h1>` +
            (pc.strap ? `<p class="lead">${esc(pc.strap)}</p>` : '') +
            `\n${pc.html}` +
            `<h2>${esc(ui.subChapters)}</h2><ul class="toc">${c.subChapters
              .map((s) => `<li>${a(s.id, tt(s.title))}${parsed[s.id].question ? ` — <span class="en">${esc(parsed[s.id].question!)}</span>` : ''}</li>`)
              .join('')}</ul>`,
        }),
      });
      for (const s of c.subChapters) {
        const ps = parsed[s.id];
        const sh = tt(s.title);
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
            schemaType: 'CollectionPage',
            body:
              `<h1>${esc(sh)}</h1>` +
              (ps.question ? `<p class="question">${esc(ps.question)}</p>` : '') +
              `\n${ps.html}` +
              `<h2>${esc(ui.articles)}</h2><p class="keywords">${esc(ui.articlesInEnglish)}</p><ul class="toc">` +
              s.articles
                .map((art) => {
                  const t = titles[art.title]?.[li];
                  return `<li><a href="${toPath(art.id)}" hreflang="en">${esc(t || art.title)}</a>${t ? ` <span class="en" lang="en" dir="ltr">(${esc(art.title)})</span>` : ''}</li>`;
                })
                .join('') +
              `</ul>`,
          }),
        });
      }
    }
  }
  return pages;
}
