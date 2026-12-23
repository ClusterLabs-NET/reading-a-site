// Google Analytics 4 & Full Navigation / Interaction Tracking Utility

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export interface ArticleStat {
  id: string;
  title: string;
  chapterTitle: string;
  views: number;
  timeSpentSeconds: number;
}

export interface AnalyticsData {
  measurementId: string;
  totalPageViews: number;
  totalTimeSpentSeconds: number;
  articles: Record<string, ArticleStat>;
  buttonClicks: Record<string, number>;
  sectionToggles: Record<string, number>;
  recentSearches: string[];
}

const STORAGE_KEY = 'reading_a_site_analytics_v1';

// The GA4 measurement id comes only from the build environment
// (VITE_GA_MEASUREMENT_ID). It is not read from the URL or from localStorage,
// so a crafted link cannot redirect visitors' analytics to another property.
function getStoredGAId(): string {
  return (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
}

let currentGAId = getStoredGAId();
let gaScriptLoaded = false;

function ensureDataLayerStub() {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function () {
      // Push standard Arguments object expected by gtag.js
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer?.push(arguments);
    };
  }
}

function sendGAEvent(eventName: string, params: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  if (!window.gtag && currentGAId) {
    ensureDataLayerStub();
  }
  const gtagFn = window.gtag;
  if (typeof gtagFn === 'function') {
    gtagFn('event', eventName, params);
  }
  touchVisit();
}

// Consent. Visitors in the EU, EEA, UK and Switzerland are asked before analytics storage is used
// (Google Consent Mode v2). Everyone else is tracked by default and can opt out from the privacy note.
// Ads storage and personalisation are always off.
const CONSENT_KEY = 'reading_a_site_consent_v1';
export type ConsentChoice = 'granted' | 'denied';

const CONSENT_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
  'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
];

const NON_CONSENT_EUROPE_TZ = /^Europe\/(Moscow|Kirov|Volgograd|Samara|Ulyanovsk|Saratov|Astrakhan|Kaliningrad|Istanbul|Minsk|Simferopol)$/;

/** Best guess from the browser's time zone, used only to decide whether to show the consent banner. */
function inConsentRegion(): boolean {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/^Europe\//.test(tz)) return !NON_CONSENT_EUROPE_TZ.test(tz);
    return /^(Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Arctic\/Longyearbyen)$/.test(tz);
  } catch {
    return false;
  }
}

export function getConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

/** Whether this browser may keep analytics data (visit counts, reading history) in local storage. */
function canStore(): boolean {
  const c = getConsent();
  if (c) return c === 'granted';
  return !inConsentRegion();
}

/** The choice in effect: the stored one, or the regional default. */
export function getEffectiveConsent(): ConsentChoice | null {
  const c = getConsent();
  if (c) return c;
  return inConsentRegion() ? null : 'granted';
}

export function shouldAskConsent(): boolean {
  return getConsent() === null && inConsentRegion();
}

export function setConsent(choice: ConsentChoice) {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Ignore
  }
  window.gtag?.('consent', 'update', { analytics_storage: choice });
  if (choice === 'granted') {
    saveVisitor();
    saveLocalData();
  } else {
    try {
      localStorage.removeItem(VISITOR_KEY);
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  sendGAEvent('consent_choice', { choice });
}

function setConsentDefaults() {
  const deniedAds = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
  window.gtag?.('consent', 'default', { ...deniedAds, analytics_storage: 'granted' });
  window.gtag?.('consent', 'default', { ...deniedAds, analytics_storage: 'denied', region: CONSENT_REGIONS });
  const stored = getConsent();
  if (stored) window.gtag?.('consent', 'update', { analytics_storage: stored });
  window.gtag?.('set', 'ads_data_redaction', true);
}

export function initGA(measurementId?: string): boolean {
  if (typeof window === 'undefined') return false;

  const id = (measurementId || currentGAId).trim();
  if (!id || !/^G-[A-Za-z0-9]+$/i.test(id)) {
    return typeof window.gtag === 'function';
  }

  currentGAId = id;

  ensureDataLayerStub();
  setConsentDefaults();

  if (!gaScriptLoaded) {
    const existing = document.querySelector(`script[src*="googletagmanager.com/gtag/js"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
      document.head.appendChild(script);
    }
    gaScriptLoaded = true;
  }

  window.gtag?.('js', new Date());
  window.gtag?.('config', id, {
    send_page_view: false, // SPA routes emit virtual page_view events with accurate titles & paths
  });

  startVisit();

  return true;
}

// 0. Visitor frequency (new vs returning, visit number, days between visits)
// Stored per browser in localStorage. A new visit starts after 30 minutes without activity,
// matching GA4's default session timeout.
const VISITOR_KEY = 'reading_a_site_visitor_v1';
const VISIT_TIMEOUT_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface VisitorState {
  firstVisit: number;
  lastActivity: number;
  visitCount: number;
  articleViews: Record<string, number>;
}

let visitor: VisitorState | null = null;

function loadVisitor(): VisitorState | null {
  try {
    const raw = localStorage.getItem(VISITOR_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (typeof v.firstVisit === 'number' && typeof v.visitCount === 'number') {
        return { articleViews: {}, lastActivity: v.firstVisit, ...v };
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

function saveVisitor() {
  if (!visitor || !canStore()) return;
  try {
    localStorage.setItem(VISITOR_KEY, JSON.stringify(visitor));
  } catch {
    // Ignore
  }
}

function visitBucket(n: number): string {
  if (n <= 1) return '1';
  if (n <= 3) return '2-3';
  if (n <= 9) return '4-9';
  if (n <= 24) return '10-24';
  return '25+';
}

function startVisit() {
  if (typeof window === 'undefined' || visitor) return;
  const now = Date.now();
  const stored = loadVisitor();

  if (stored && now - stored.lastActivity < VISIT_TIMEOUT_MS) {
    // Same visit continuing (reload or new tab within 30 minutes)
    visitor = stored;
  } else {
    const isNew = !stored;
    const daysSinceLast = stored ? Math.floor((now - stored.lastActivity) / DAY_MS) : 0;
    visitor = stored
      ? { ...stored, visitCount: stored.visitCount + 1 }
      : { firstVisit: now, lastActivity: now, visitCount: 1, articleViews: {} };

    sendGAEvent('visit_start', {
      visitor_type: isNew ? 'new' : 'returning',
      visit_number: visitor.visitCount,
      days_since_last_visit: daysSinceLast,
      days_since_first_visit: Math.floor((now - visitor.firstVisit) / DAY_MS),
    });
  }

  visitor.lastActivity = now;
  saveVisitor();

  window.gtag?.('set', 'user_properties', {
    visitor_type: visitor.visitCount > 1 ? 'returning' : 'new',
    visit_count_bucket: visitBucket(visitor.visitCount),
  });
}

function touchVisit() {
  if (!visitor) return;
  visitor.lastActivity = Date.now();
  saveVisitor();
}

export function getGAMeasurementId(): string {
  return currentGAId;
}

function loadLocalData(): AnalyticsData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        measurementId: currentGAId,
        totalPageViews: parsed.totalPageViews || 0,
        totalTimeSpentSeconds: parsed.totalTimeSpentSeconds || 0,
        articles: parsed.articles || {},
        buttonClicks: parsed.buttonClicks || {},
        sectionToggles: parsed.sectionToggles || {},
        recentSearches: parsed.recentSearches || [],
      };
    }
  } catch {
    // Ignore
  }

  return {
    measurementId: currentGAId,
    totalPageViews: 0,
    totalTimeSpentSeconds: 0,
    articles: {},
    buttonClicks: {},
    sectionToggles: {},
    recentSearches: [],
  };
}

let localData: AnalyticsData = loadLocalData();

function saveLocalData() {
  if (!canStore()) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(localData));
  } catch {
    // Ignore
  }
}

// 1. Page, Sub-page & Virtual Route Views
export function trackPageView(
  pageTitle: string,
  virtualPath: string,
  meta?: {
    pageHash?: string;
    contentGroup?: string;
    itemId?: string;
    parentChapter?: string;
    parentSubChapter?: string;
  }
) {
  localData.totalPageViews++;
  saveLocalData();

  const normalizedPath = virtualPath.startsWith('/') ? virtualPath : `/${virtualPath}`;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const search = typeof window !== 'undefined' ? window.location.search : '';

  sendGAEvent('page_view', {
    page_title: pageTitle,
    page_path: normalizedPath,
    page_location: `${origin}${normalizedPath}${search}`,
    page_hash: meta?.pageHash || (typeof window !== 'undefined' ? window.location.pathname : '#home'),
    content_group: meta?.contentGroup || 'page',
    item_id: meta?.itemId || '',
    parent_chapter: meta?.parentChapter || '',
    parent_subchapter: meta?.parentSubChapter || '',
  });
}

// 2. Specific Hierarchy View Events (Intro, Chapter, Sub-chapter, Article, Index)
export function trackIntroView(introId: string, introTitle: string, partNum: number) {
  sendGAEvent('view_intro_part', {
    intro_id: introId,
    intro_title: introTitle,
    part_number: partNum,
  });
}

export function trackChapterView(chapterId: string, chapterTitle: string, chapterNum: number) {
  sendGAEvent('view_chapter', {
    chapter_id: chapterId,
    chapter_title: chapterTitle,
    chapter_number: chapterNum,
  });
}

export function trackSubChapterView(
  subChapterId: string,
  subChapterTitle: string,
  chapterId: string,
  chapterTitle: string,
  subChapterNum: number
) {
  sendGAEvent('view_subchapter', {
    subchapter_id: subChapterId,
    subchapter_title: subChapterTitle,
    chapter_id: chapterId,
    chapter_title: chapterTitle,
    subchapter_number: subChapterNum,
  });
}

export function trackArticleView(
  articleId: string,
  articleTitle: string,
  chapterTitle: string,
  subChapterTitle?: string,
  chapterId?: string,
  subChapterId?: string
) {
  if (!localData.articles[articleId]) {
    localData.articles[articleId] = {
      id: articleId,
      title: articleTitle,
      chapterTitle,
      views: 0,
      timeSpentSeconds: 0,
    };
  }
  localData.articles[articleId].views++;
  saveLocalData();

  let viewNumber = 1;
  if (visitor) {
    viewNumber = (visitor.articleViews[articleId] || 0) + 1;
    visitor.articleViews[articleId] = viewNumber;
    saveVisitor();
  }

  sendGAEvent('article_view', {
    article_id: articleId,
    article_title: articleTitle,
    chapter_id: chapterId || '',
    chapter: chapterTitle,
    subchapter_id: subChapterId || '',
    subchapter: subChapterTitle || '',
    view_number: viewNumber,
    is_repeat_view: viewNumber > 1 ? 'yes' : 'no',
    visit_number: visitor?.visitCount || 1,
  });
}

export function trackIndexView(indexId: string, indexTitle: string) {
  sendGAEvent('view_index_page', {
    index_id: indexId,
    index_title: indexTitle,
  });
}

// 3. Expand & Collapse Boxes (Sidebar Sections, Chapters, Sub-chapters & Mobile Drawer)
export function trackSectionToggle(params: {
  sectionLevel: 'introduction' | 'chapter' | 'subchapter' | 'contents_drawer';
  sectionId: string;
  sectionTitle: string;
  action: 'expand' | 'collapse';
  parentChapter?: string;
}) {
  const key = `${params.action}:${params.sectionLevel}:${params.sectionId}`;
  localData.sectionToggles[key] = (localData.sectionToggles[key] || 0) + 1;
  saveLocalData();

  const payload = {
    section_level: params.sectionLevel,
    section_id: params.sectionId,
    section_title: params.sectionTitle,
    toggle_action: params.action,
    parent_chapter: params.parentChapter || '',
  };

  // Emit unified section_toggle plus explicit section_expand / section_collapse for easy GA4 filtering
  sendGAEvent('section_toggle', payload);
  sendGAEvent(params.action === 'expand' ? 'section_expand' : 'section_collapse', payload);
}

// 4. All Navigation Clicks (Sidebar, Breadcrumbs, Cards, Tables, Pager, TOC Jumps, Footer)
export function trackNavigationClick(params: {
  navSource:
    | 'sidebar'
    | 'header_brand'
    | 'breadcrumb'
    | 'home_chapter_card'
    | 'chapter_table'
    | 'chapter_article_list'
    | 'subchapter_table'
    | 'pager'
    | 'toc_desktop'
    | 'toc_mobile'
    | 'index_az'
    | 'index_keywords'
    | 'index_resources'
    | 'search_results'
    | 'footer';
  targetType:
    | 'home'
    | 'intro'
    | 'chapter'
    | 'subchapter'
    | 'article'
    | 'index'
    | 'section_anchor';
  targetId: string;
  targetTitle: string;
  direction?: 'previous' | 'up' | 'next';
  parentSection?: string;
}) {
  const clickKey = `nav:${params.navSource}`;
  localData.buttonClicks[clickKey] = (localData.buttonClicks[clickKey] || 0) + 1;
  saveLocalData();

  sendGAEvent('navigation_click', {
    nav_source: params.navSource,
    target_type: params.targetType,
    target_id: params.targetId,
    target_title: params.targetTitle,
    direction: params.direction || '',
    parent_section: params.parentSection || '',
  });

  if (params.navSource === 'pager' && params.direction) {
    sendGAEvent('pager_click', {
      direction: params.direction,
      target_type: params.targetType,
      target_id: params.targetId,
      target_title: params.targetTitle,
    });
  }

  if (params.navSource === 'toc_desktop' || params.navSource === 'toc_mobile') {
    sendGAEvent('toc_jump', {
      toc_source: params.navSource,
      section_id: params.targetId,
      section_title: params.targetTitle,
      parent_page: params.parentSection || '',
    });
  }
}

// 5. Reading Time Engagement
export function trackTimeSpent(articleId: string, seconds: number) {
  if (seconds <= 0) return;
  localData.totalTimeSpentSeconds += seconds;
  if (localData.articles[articleId]) {
    localData.articles[articleId].timeSpentSeconds += seconds;
  }
  saveLocalData();

  sendGAEvent('article_reading_time', {
    article_id: articleId,
    engagement_time_sec: seconds,
  });
}

// 5b. Article reading engagement: active reading time, scroll depth, sections reached, completion.
// Active time counts only while the tab is visible and the reader has scrolled, moved, typed or
// touched within the last 60 seconds, so idle or background tabs do not inflate durations.
// One summary event (article_reading_time) is sent when the reader leaves the article.
const IDLE_AFTER_MS = 60 * 1000;
const SCROLL_MILESTONES = [25, 50, 75, 100];
const COMPLETE_DEPTH = 90;
const COMPLETE_MIN_SECONDS = 20;

function durationBucket(sec: number): string {
  if (sec < 10) return '0-10s';
  if (sec < 30) return '10-30s';
  if (sec < 120) return '30s-2m';
  if (sec < 300) return '2-5m';
  if (sec < 900) return '5-15m';
  return '15m+';
}

export interface ArticleReadInfo {
  id: string;
  title: string;
  chapterTitle: string;
  subChapterTitle?: string;
  sections: { id: string; title: string }[];
  endElementId: string;
}

export function startArticleReading(info: ArticleReadInfo): () => void {
  if (typeof window === 'undefined') return () => {};

  let activeSeconds = 0;
  let lastInteraction = Date.now();
  let maxDepth = 0;
  let completed = false;
  let finished = false;
  const firedMilestones = new Set<number>();
  const seenSections = new Set<string>();

  const base = {
    article_id: info.id,
    article_title: info.title,
    chapter: info.chapterTitle,
    subchapter: info.subChapterTitle || '',
  };

  const markActive = () => {
    lastInteraction = Date.now();
  };

  const checkComplete = () => {
    if (!completed && maxDepth >= COMPLETE_DEPTH && activeSeconds >= COMPLETE_MIN_SECONDS) {
      completed = true;
      sendGAEvent('article_read_complete', { ...base, engagement_time_sec: activeSeconds });
    }
  };

  const measureDepth = () => {
    const end = document.getElementById(info.endElementId);
    if (!end) return;
    const articleBottom = end.getBoundingClientRect().top + window.scrollY;
    const startTop = Math.min(articleBottom, window.innerHeight);
    const span = Math.max(1, articleBottom - startTop);
    const viewedBottom = window.scrollY + window.innerHeight;
    const pct =
      articleBottom <= window.innerHeight
        ? 100
        : Math.round(Math.min(100, Math.max(0, ((viewedBottom - startTop) / span) * 100)));
    if (pct <= maxDepth) return;
    maxDepth = pct;
    for (const m of SCROLL_MILESTONES) {
      if (pct >= m && !firedMilestones.has(m)) {
        firedMilestones.add(m);
        sendGAEvent('article_scroll', { ...base, percent_scrolled: m });
      }
    }
    checkComplete();
  };

  let rafPending = false;
  const onScroll = () => {
    markActive();
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      measureDepth();
    });
  };

  // Active-time clock
  const tick = setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - lastInteraction < IDLE_AFTER_MS) {
      activeSeconds++;
      checkComplete();
    }
  }, 1000);

  // Sections reached (each heading reported once per article view)
  let observer: IntersectionObserver | null = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).id;
          if (seenSections.has(id)) continue;
          seenSections.add(id);
          const idx = info.sections.findIndex((s) => s.id === id);
          sendGAEvent('article_section_view', {
            ...base,
            section_id: id,
            section_title: idx >= 0 ? info.sections[idx].title : id,
            section_index: idx + 1,
            sections_total: info.sections.length,
          });
        }
      },
      { rootMargin: '0px 0px -40% 0px' }
    );
    for (const s of info.sections) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
  }

  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(tick);
    observer?.disconnect();
    window.removeEventListener('scroll', onScroll);
    for (const ev of ['mousemove', 'keydown', 'touchstart', 'click']) {
      window.removeEventListener(ev, markActive);
    }
    window.removeEventListener('pagehide', finish);

    if (activeSeconds > 0) {
      localData.totalTimeSpentSeconds += activeSeconds;
      if (localData.articles[info.id]) {
        localData.articles[info.id].timeSpentSeconds += activeSeconds;
      }
      saveLocalData();
    }

    sendGAEvent('article_reading_time', {
      ...base,
      engagement_time_sec: activeSeconds,
      duration_bucket: durationBucket(activeSeconds),
      max_scroll_percent: maxDepth,
      sections_seen: seenSections.size,
      sections_total: info.sections.length,
      read_complete: completed ? 'yes' : 'no',
      transport_type: 'beacon',
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  for (const ev of ['mousemove', 'keydown', 'touchstart', 'click']) {
    window.addEventListener(ev, markActive, { passive: true });
  }
  window.addEventListener('pagehide', finish);

  // First measurement once the article has rendered
  requestAnimationFrame(measureDepth);

  return finish;
}

// 5c. Language switching
export function trackLanguageSwitch(params: {
  source: 'language_menu' | 'other_languages';
  toLanguage: string;
  pageId: string;
  translatedPage: boolean;
}) {
  sendGAEvent('language_switch', {
    switch_source: params.source,
    to_language: params.toLanguage,
    page_id: params.pageId,
    translated_page: params.translatedPage ? 'yes' : 'no',
    transport_type: 'beacon',
  });
}

// 6. Action Buttons, Chips, Modals & Outbound Links
export function trackButtonClick(buttonName: string, meta?: Record<string, unknown>) {
  localData.buttonClicks[buttonName] = (localData.buttonClicks[buttonName] || 0) + 1;
  saveLocalData();

  sendGAEvent('click_button', {
    button_name: buttonName,
    ...meta,
  });
}

// 7. Search & Index Filtering
export function trackSearch(query: string, resultsCount: number, trigger: 'live' | 'submit' | 'chip' = 'live') {
  const clean = query.trim();
  if (!clean) return;
  if (!localData.recentSearches.includes(clean)) {
    localData.recentSearches.unshift(clean);
    if (localData.recentSearches.length > 20) {
      localData.recentSearches.pop();
    }
  }
  saveLocalData();

  sendGAEvent('search', {
    search_term: clean,
    results_count: resultsCount,
    search_trigger: trigger,
  });
  if (resultsCount === 0) {
    sendGAEvent('search_no_results', {
      search_term: clean,
      search_trigger: trigger,
    });
  }
}

export function trackIndexFilter(indexPage: 'keywords' | 'resources', filterTerm: string) {
  const clean = filterTerm.trim();
  if (!clean) return;
  sendGAEvent('filter_index', {
    index_page: indexPage,
    filter_term: clean,
  });
}

export function getAnalyticsSnapshot(): AnalyticsData {
  return {
    ...localData,
    measurementId: currentGAId,
  };
}

export function clearAnalyticsData() {
  localData = {
    measurementId: currentGAId,
    totalPageViews: 0,
    totalTimeSpentSeconds: 0,
    articles: {},
    buttonClicks: {},
    sectionToggles: {},
    recentSearches: [],
  };
  saveLocalData();
}
