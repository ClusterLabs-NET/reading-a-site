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
}

export function initGA(measurementId?: string): boolean {
  if (typeof window === 'undefined') return false;

  const id = (measurementId || currentGAId).trim();
  if (!id || !/^G-[A-Za-z0-9]+$/i.test(id)) {
    return typeof window.gtag === 'function';
  }

  currentGAId = id;

  ensureDataLayerStub();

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

  return true;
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

  sendGAEvent('article_view', {
    article_id: articleId,
    article_title: articleTitle,
    chapter_id: chapterId || '',
    chapter: chapterTitle,
    subchapter_id: subChapterId || '',
    subchapter: subChapterTitle || '',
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
