/**
 * Path-based routing for Reading a Site.
 *
 * Every page has a real URL (e.g. /articles/surface-water-and-runoff/) so that
 * search engines can index it and so that each page can be pre-rendered as its
 * own HTML file at build time. Internally the app still identifies pages by id
 * ("a-surface-water-and-runoff", "c-human-systems", ...). This module is the
 * single place that maps between the two. It is shared by the browser app and
 * by the build script (scripts/build-static.ts), so both always agree.
 */

const FIXED: Record<string, string> = {
  home: '/',
  'index-az': '/index/articles/',
  'index-keywords': '/index/keywords/',
  'index-resources': '/index/resources/',
  'search-results': '/search/',
};

const FIXED_REVERSE: Record<string, string> = Object.fromEntries(
  Object.entries(FIXED).map(([id, p]) => [p, id])
);

/** Page id -> URL path (always with a trailing slash). */
export function toPath(id: string): string {
  const clean = id.replace(/^#/, '');
  if (!clean || clean === 'home') return '/';
  if (FIXED[clean]) return FIXED[clean];
  if (clean.startsWith('intro-')) return `/introduction/${clean.slice(6)}/`;
  if (clean.startsWith('c-')) return `/chapters/${clean.slice(2)}/`;
  if (clean.startsWith('s-')) return `/subchapters/${clean.slice(2)}/`;
  if (clean.startsWith('a-')) return `/articles/${clean.slice(2)}/`;
  return `/${clean}/`;
}

/** URL path -> page id. Unknown paths return "not-found:<path>". */
export function pathToId(pathname: string): string {
  let p = pathname || '/';
  if (!p.endsWith('/')) p += '/';
  p = p.replace(/\/index\.html\/$/, '/');
  if (FIXED_REVERSE[p]) return FIXED_REVERSE[p];
  const m = p.match(/^\/(introduction|chapters|subchapters|articles)\/([a-z0-9-]+)\/$/);
  if (m) {
    const prefix = { introduction: 'intro-', chapters: 'c-', subchapters: 's-', articles: 'a-' }[m[1]];
    return `${prefix}${m[2]}`;
  }
  return `not-found:${p}`;
}

export const LOCATION_EVENT = 'ras:locationchange';

/** Client-side navigation to a page id (or a full path). */
export function navigate(idOrPath: string, opts: { replace?: boolean; search?: string } = {}): void {
  const path = idOrPath.startsWith('/') ? idOrPath : toPath(idOrPath);
  const url = path + (opts.search || '');
  const current = window.location.pathname + window.location.search;
  if (url !== current) {
    if (opts.replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  }
  window.dispatchEvent(new Event(LOCATION_EVENT));
}

/**
 * Old links used hash routing (/#a-some-article). Convert them to the new
 * path once, on first load, so shared links keep working.
 */
export function upgradeLegacyHash(): void {
  const h = window.location.hash;
  if (h && h.length > 1 && window.location.pathname === '/') {
    window.history.replaceState(null, '', toPath(h.slice(1)));
  }
}

/**
 * Intercept clicks on same-site links so navigation happens without a full
 * page load. API, static files and modified clicks are left to the browser.
 */
export function installLinkInterceptor(): () => void {
  const handler = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.('a');
    if (!a) return;
    const href = a.getAttribute('href');
    if (!href || !href.startsWith('/') || href.startsWith('//')) return;
    if (a.target && a.target !== '_self') return;
    if (a.hasAttribute('download')) return;
    // Translated pages (/ar/, /zh/, ...) are separate static pages, not part of the reader.
    if (/^\/(ar|zh|de|fr|es|ru|it|el|hi|ja)(\/|$)/.test(href)) return;
    if (href.startsWith('/api') || /\.[a-z0-9]+$/i.test(href.split('?')[0])) return;
    e.preventDefault();
    const [p, q] = href.split('?');
    navigate(p, { search: q ? `?${q}` : '' });
  };
  document.addEventListener('click', handler);
  return () => document.removeEventListener('click', handler);
}
