import React, { useEffect, useState, useMemo, useRef } from 'react';
import { parseContent, slugify } from './parser';
import OtherLanguages from './components/OtherLanguages';
import i18nTitles from './i18n/titles.json';

/** Article titles in ar, zh, de, fr, es, ru, lower-cased, for multilingual search. */
const TRANSLATED_TITLES: Record<string, string> = Object.fromEntries(
  Object.entries(i18nTitles.titles as Record<string, string[]>).map(([en, tr]) => [en, tr.join(' ').toLowerCase()])
);
import { toPath, pathToId, navigate, upgradeLegacyHash, installLinkInterceptor, LOCATION_EVENT } from './routes';
import { BookData, Article } from './types';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { Footer } from './components/Footer';
import { BlockRenderer } from './components/BlockRenderer';
import { InfoModal } from './components/InfoModal';
import { PrivacyModal } from './components/PrivacyModal';
import { ConsentBanner } from './components/ConsentBanner';
import {
  initGA,
  trackPageView,
  trackIntroView,
  trackChapterView,
  trackSubChapterView,
  trackArticleView,
  trackIndexView,
  startArticleReading,
  trackButtonClick,
  trackNavigationClick,
  trackSectionToggle,
  trackSearch,
  trackIndexFilter,
  shouldAskConsent,
} from './utils/analytics';

function buildExcerpt(art: Article, query: string): string {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';

  let sourceText = '';
  if (art.lead && words.some((w) => art.lead.toLowerCase().includes(w))) {
    sourceText = art.lead;
  } else if (art.question && words.some((w) => art.question.toLowerCase().includes(w))) {
    sourceText = art.question;
  } else {
    sourceText = art.sections
      .flatMap((s) =>
        s.blocks.flatMap((b) => {
          if (b.type === 'p' || b.type === 'h3' || b.type === 'quote') return [b.text];
          if (b.type === 'list') return b.items;
          return [];
        })
      )
      .join(' ');
  }

  if (!sourceText) {
    sourceText = art.lead || art.question || '';
  }

  let earliestIdx = -1;
  const lowerSource = sourceText.toLowerCase();
  for (const w of words) {
    const idx = lowerSource.indexOf(w);
    if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
      earliestIdx = idx;
    }
  }

  let excerpt = '';
  if (earliestIdx === -1) {
    excerpt = sourceText.slice(0, 160);
  } else {
    let start = Math.max(0, earliestIdx - 35);
    while (start > 0 && !/\s/.test(sourceText[start])) {
      start--;
    }
    let end = Math.min(sourceText.length, earliestIdx + 120);
    while (end < sourceText.length && !/\s/.test(sourceText[end])) {
      end++;
    }
    excerpt = sourceText.slice(start, end).trim();
    if (start > 0) excerpt = '… ' + excerpt;
    if (end < sourceText.length) excerpt = excerpt + ' …';
  }

  const escaped = excerpt
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const escapedWords = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escapedWords.join('|')})`, 'gi');
  return escaped.replace(regex, '<mark>$1</mark>');
}

export default function App() {
  const [bookData, setBookData] = useState<BookData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentHash, setCurrentHash] = useState<string>(() => {
    upgradeLegacyHash();
    return `#${pathToId(window.location.pathname)}`;
  });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [navOpen, setNavOpen] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<string>('');
  const [resourceFilter, setResourceFilter] = useState<string>('');
  const [keywordFilter, setKeywordFilter] = useState<string>('');
  const [infoOpen, setInfoOpen] = useState<boolean>(false);
  const [privacyOpen, setPrivacyOpen] = useState<boolean>(false);
  const [askConsent, setAskConsent] = useState<boolean>(() => shouldAskConsent());
  const openPrivacy = () => {
    setInfoOpen(false);
    setPrivacyOpen(true);
  };

  const lastTrackedHashRef = useRef<string | null>(null);
  const lastTrackedSearchRef = useRef<string>('');

  useEffect(() => {
    initGA();
    fetch('/content.md')
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to load content.md: HTTP ${res.status}`);
        }
        return res.text();
      })
      .then((text) => {
        try {
          const parsed = parseContent(text);
          setBookData(parsed);
        } catch (err: unknown) {
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      })
      .catch((err) => {
        setLoadError(`Network error loading content.md: ${err.message}`);
      });
  }, []);

  useEffect(() => {
    const onLocationChange = () => {
      setCurrentHash(`#${pathToId(window.location.pathname)}`);
      window.scrollTo(0, 0);
    };
    const removeInterceptor = installLinkInterceptor();
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener(LOCATION_EVENT, onLocationChange);
    // Search page opened directly (/search/?q=...)
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) setSearchQuery(q);
    return () => {
      removeInterceptor();
      window.removeEventListener('popstate', onLocationChange);
      window.removeEventListener(LOCATION_EVENT, onLocationChange);
    };
  }, []);

  useEffect(() => {
    const isHome = currentHash === '#home' || currentHash === '' || currentHash === '#';
    if (isHome) {
      document.body.classList.add('is-home');
    } else {
      document.body.classList.remove('is-home');
    }
  }, [currentHash]);

  useEffect(() => {
    if (navOpen) {
      document.body.classList.add('nav-open');
    } else {
      document.body.classList.remove('nav-open');
    }
  }, [navOpen]);

  const searchResults = useMemo(() => {
    if (!bookData || searchQuery.trim().length < 2) return [];
    const query = searchQuery.trim();
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    const matched: { art: Article; tier: number }[] = [];

    for (const art of bookData.articles) {
      const translated = TRANSLATED_TITLES[art.title] || '';
      const titleMatch = words.every((w) => art.searchTitle.includes(w) || translated.includes(w));
      const termsMatch = words.every((w) => art.searchTerms.some((t) => t.includes(w)));
      const leadMatch = words.every((w) => art.searchLeadAndQuestion.includes(w));
      const bodyMatch = words.every((w) => art.searchBody.includes(w));

      const allText = `${art.searchTitle} ${translated} ${art.searchTerms.join(' ')} ${art.searchLeadAndQuestion} ${art.searchBody}`;
      const allMatch = words.every((w) => allText.includes(w));

      if (!allMatch) continue;

      let tier = 4;
      if (titleMatch) tier = 1;
      else if (termsMatch) tier = 2;
      else if (leadMatch) tier = 3;
      else if (bodyMatch) tier = 4;

      matched.push({ art, tier });
    }

    matched.sort((a, b) => a.tier - b.tier || a.art.title.localeCompare(b.art.title));

    return matched.slice(0, 60).map(({ art }) => ({
      art,
      excerpt: buildExcerpt(art, query),
    }));
  }, [bookData, searchQuery]);

  // Debounced live search analytics so queries typed without Enter are captured accurately
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!bookData || clean.length < 2) return;
    const timer = setTimeout(() => {
      if (lastTrackedSearchRef.current !== clean) {
        lastTrackedSearchRef.current = clean;
        trackSearch(clean, searchResults.length, 'live');
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [bookData, searchQuery, searchResults.length]);

  // Debounced index filter tracking
  useEffect(() => {
    const clean = keywordFilter.trim();
    if (clean.length < 2) return;
    const timer = setTimeout(() => {
      trackIndexFilter('keywords', clean);
    }, 800);
    return () => clearTimeout(timer);
  }, [keywordFilter]);

  useEffect(() => {
    const clean = resourceFilter.trim();
    if (clean.length < 2) return;
    const timer = setTimeout(() => {
      trackIndexFilter('resources', clean);
    }, 800);
    return () => clearTimeout(timer);
  }, [resourceFilter]);

  const handleToggleMenu = () => {
    const next = !navOpen;
    setNavOpen(next);
    trackSectionToggle({
      sectionLevel: 'contents_drawer',
      sectionId: 'contents_drawer',
      sectionTitle: 'Contents Menu Drawer',
      action: next ? 'expand' : 'collapse',
    });
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (val.trim().length >= 2) {
      navigate('search-results', { replace: pathToId(window.location.pathname) === 'search-results', search: `?q=${encodeURIComponent(val.trim())}` });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (clean.length >= 2) {
      navigate('search-results', { search: `?q=${encodeURIComponent(clean)}` });
      lastTrackedSearchRef.current = clean;
      trackSearch(clean, searchResults.length, 'submit');
    }
  };

  const handleKeywordSearch = (term: string, sourcePage?: string) => {
    lastTrackedSearchRef.current = term.trim();
    setSearchQuery(term);
    navigate('search-results', { search: `?q=${encodeURIComponent(term.trim())}` });
    window.scrollTo(0, 0);
    trackButtonClick('keyword_search', {
      term,
      source_page: sourcePage || currentHash || '#home',
    });
  };

  const handleCopyMarkdown = (art: Article) => {
    trackButtonClick('copy_markdown', {
      article_id: art.id,
      article_title: art.title,
      chapter_title: art.chapterTitle,
      subchapter_title: art.subChapterTitle,
    });
    if (navigator.clipboard) {
      navigator.clipboard.writeText(art.rawMarkdown).then(() => {
        setExportStatus('Copied to clipboard');
        setTimeout(() => setExportStatus(''), 3000);
      });
    }
  };

  const handleDownloadMarkdown = (art: Article) => {
    trackButtonClick('download_markdown', {
      article_id: art.id,
      article_title: art.title,
      chapter_title: art.chapterTitle,
      subchapter_title: art.subChapterTitle,
    });
    const blob = new Blob([art.rawMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${art.slug}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportStatus(`Downloaded ${art.slug}.md`);
    setTimeout(() => setExportStatus(''), 3000);
  };

  const scrollToSection = (
    id: string,
    label?: string,
    tocSource?: 'toc_desktop' | 'toc_mobile'
  ) => {
    if (tocSource && label) {
      trackNavigationClick({
        navSource: tocSource,
        targetType: 'section_anchor',
        targetId: id,
        targetTitle: label,
        parentSection: currentHash || '#home',
      });
    }
    const elem = document.getElementById(id);
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const hashWithoutPound = currentHash.replace(/^#/, '');
  const isHome = currentHash === '#home' || currentHash === '' || currentHash === '#';
  const isIndexAZ = currentHash === '#index-az';
  const isIndexKeywords = currentHash === '#index-keywords';
  const isIndexResources = currentHash === '#index-resources';
  const isSearchResults = currentHash === '#search-results';

  const currentIntroPart = useMemo(() => {
    if (!bookData || !hashWithoutPound.startsWith('intro-')) return null;

    const direct = bookData.introParts.find((p) => p.id === hashWithoutPound);
    if (direct) return direct;

    if (
      hashWithoutPound === 'intro-who-it-is-for-and-what-it-is-used-for' ||
      hashWithoutPound === 'intro-how-this-book-was-made'
    ) {
      return bookData.introParts.find((p) => p.id === 'intro-about-this-book') || null;
    }
    if (
      hashWithoutPound === 'intro-the-six-questions' ||
      hashWithoutPound === 'intro-the-six-scales'
    ) {
      return (
        bookData.introParts.find((p) => p.id === 'intro-the-six-questions-and-six-scales') || null
      );
    }
    if (
      hashWithoutPound === 'intro-from-questions-to-decisions' ||
      hashWithoutPound === 'intro-how-the-book-is-organised' ||
      hashWithoutPound === 'intro-finding-your-way' ||
      hashWithoutPound === 'intro-how-an-article-is-organised' ||
      hashWithoutPound === 'intro-how-to-use-it' ||
      hashWithoutPound === 'intro-principles-of-reading'
    ) {
      return bookData.introParts.find((p) => p.id === 'intro-instructions') || null;
    }

    return null;
  }, [bookData, hashWithoutPound]);

  const currentChapter = useMemo(() => {
    if (!bookData || !hashWithoutPound.startsWith('c-')) return null;
    return bookData.chapters.find((c) => c.id === hashWithoutPound) || null;
  }, [bookData, hashWithoutPound]);

  const currentSubChapter = useMemo(() => {
    if (!bookData || !hashWithoutPound.startsWith('s-')) return null;
    return bookData.subChapters.find((s) => s.id === hashWithoutPound) || null;
  }, [bookData, hashWithoutPound]);

  const currentArticle = useMemo(() => {
    if (!bookData || !hashWithoutPound.startsWith('a-')) return null;
    return bookData.articlesById[hashWithoutPound] || null;
  }, [bookData, hashWithoutPound]);

  // Keep document.title synchronized (including live search updates)
  useEffect(() => {
    let title = 'Reading a Site | A Guidebook for Spatial Contexts';
    if (currentArticle) {
      title = `${currentArticle.title} — Reading a Site`;
    } else if (currentSubChapter) {
      title = `${currentSubChapter.title} — Reading a Site`;
    } else if (currentChapter) {
      title = `${currentChapter.title} — Reading a Site`;
    } else if (currentIntroPart) {
      title = `${currentIntroPart.title} — Reading a Site`;
    } else if (isIndexAZ) {
      title = 'Articles, A to Z — Reading a Site';
    } else if (isIndexKeywords) {
      title = 'Keywords Index — Reading a Site';
    } else if (isIndexResources) {
      title = 'Resources & Works Cited — Reading a Site';
    } else if (isSearchResults) {
      title = searchQuery.trim()
        ? `Search: "${searchQuery.trim()}" — Reading a Site`
        : 'Search — Reading a Site';
    }
    document.title = title;
  }, [
    currentArticle,
    currentSubChapter,
    currentChapter,
    currentIntroPart,
    isIndexAZ,
    isIndexKeywords,
    isIndexResources,
    isSearchResults,
    searchQuery,
  ]);

  // Emit accurate GA4 virtual page_view + hierarchy view events after bookData & route resolve
  useEffect(() => {
    if (!bookData) return;
    const normalizedHash = currentHash || '#home';
    if (lastTrackedHashRef.current === normalizedHash) return;
    lastTrackedHashRef.current = normalizedHash;

    let title = 'Reading a Site | A Guidebook for Spatial Contexts';
    let virtualPath = '/';
    let contentGroup = 'home';
    let itemId = 'home';
    let parentChapter = '';
    let parentSubChapter = '';

    if (currentArticle) {
      title = `${currentArticle.title} — Reading a Site`;
      virtualPath = `/article/${currentArticle.id}`;
      contentGroup = 'article';
      itemId = currentArticle.id;
      parentChapter = currentArticle.chapterTitle;
      parentSubChapter = currentArticle.subChapterTitle;
    } else if (currentSubChapter) {
      title = `${currentSubChapter.title} — Reading a Site`;
      virtualPath = `/subchapter/${currentSubChapter.id}`;
      contentGroup = 'subchapter';
      itemId = currentSubChapter.id;
      parentChapter = currentSubChapter.chapterTitle;
      trackSubChapterView(
        currentSubChapter.id,
        currentSubChapter.title,
        currentSubChapter.chapterId,
        currentSubChapter.chapterTitle,
        currentSubChapter.subChapterNum
      );
    } else if (currentChapter) {
      title = `${currentChapter.title} — Reading a Site`;
      virtualPath = `/chapter/${currentChapter.id}`;
      contentGroup = 'chapter';
      itemId = currentChapter.id;
      trackChapterView(currentChapter.id, currentChapter.title, currentChapter.chapterNum);
    } else if (currentIntroPart) {
      title = `${currentIntroPart.title} — Reading a Site`;
      virtualPath = `/introduction/${currentIntroPart.id}`;
      contentGroup = 'introduction';
      itemId = currentIntroPart.id;
      trackIntroView(currentIntroPart.id, currentIntroPart.title, currentIntroPart.partNum);
    } else if (isIndexAZ) {
      title = 'Articles, A to Z — Reading a Site';
      virtualPath = '/index/articles-a-z';
      contentGroup = 'index';
      itemId = 'index-az';
      trackIndexView('index-az', 'Articles, A to Z');
    } else if (isIndexKeywords) {
      title = 'Keywords Index — Reading a Site';
      virtualPath = '/index/keywords';
      contentGroup = 'index';
      itemId = 'index-keywords';
      trackIndexView('index-keywords', 'Keywords Index');
    } else if (isIndexResources) {
      title = 'Resources & Works Cited — Reading a Site';
      virtualPath = '/index/resources';
      contentGroup = 'index';
      itemId = 'index-resources';
      trackIndexView('index-resources', 'Resources & Works Cited');
    } else if (isSearchResults) {
      title = 'Search — Reading a Site';
      virtualPath = '/search';
      contentGroup = 'search';
      itemId = 'search-results';
    } else if (!isHome) {
      title = 'Page Not Found — Reading a Site';
      virtualPath = `/not-found/${hashWithoutPound}`;
      contentGroup = 'not_found';
      itemId = hashWithoutPound;
    }

    document.title = title;
    // Real URLs now exist, so report the actual path to analytics.
    if (contentGroup !== 'not_found') virtualPath = window.location.pathname;
    trackPageView(title, virtualPath, {
      pageHash: normalizedHash,
      contentGroup,
      itemId,
      parentChapter,
      parentSubChapter,
    });
  }, [
    bookData,
    currentHash,
    hashWithoutPound,
    isHome,
    currentArticle,
    currentSubChapter,
    currentChapter,
    currentIntroPart,
    isIndexAZ,
    isIndexKeywords,
    isIndexResources,
    isSearchResults,
  ]);

  // Article view + reading time tracker
  useEffect(() => {
    if (!currentArticle) return;
    trackArticleView(
      currentArticle.id,
      currentArticle.title,
      currentArticle.chapterTitle,
      currentArticle.subChapterTitle,
      currentArticle.chapterId,
      currentArticle.subChapterId
    );
    const stopReading = startArticleReading({
      id: currentArticle.id,
      title: currentArticle.title,
      chapterTitle: currentArticle.chapterTitle,
      subChapterTitle: currentArticle.subChapterTitle,
      sections: currentArticle.sections.map((s) => ({ id: s.id, title: s.title })),
      endElementId: 'article-end',
    });
    return stopReading;
  }, [currentArticle]);

  if (loadError) {
    return (
      <div style={{ padding: 40, color: 'var(--ink)' }}>
        <h1>Error Loading Content</h1>
        <p>{loadError}</p>
      </div>
    );
  }

  if (!bookData) {
    return null;
  }

  const tocHeadings: { id: string; title: string }[] = [];
  if (currentArticle) {
    for (const sec of currentArticle.sections) {
      tocHeadings.push({ id: sec.id, title: sec.title });
    }
    if (currentArticle.terms.length > 0) {
      tocHeadings.push({ id: 'sec-search-terms', title: 'Search terms' });
    }
  } else if (currentIntroPart) {
    for (const blk of currentIntroPart.blocks) {
      if (blk.type === 'h3') {
        tocHeadings.push({
          id: `sec-${slugify(blk.text)}`,
          title: blk.text,
        });
      }
    }
  } else if (currentSubChapter) {
    for (const sec of currentSubChapter.sections) {
      tocHeadings.push({ id: sec.id, title: sec.title });
    }
    tocHeadings.push({ id: 'sec-sub-articles', title: 'Articles in this sub-chapter' });
    if (currentSubChapter.keywords.length > 0) {
      tocHeadings.push({ id: 'sec-keywords', title: 'Keywords' });
    }
  } else if (currentChapter) {
    for (const sec of currentChapter.sections) {
      tocHeadings.push({ id: sec.id, title: sec.title });
    }
    if (currentChapter.keywords.length > 0) {
      tocHeadings.push({ id: 'sec-keywords', title: 'Keywords' });
    }
    tocHeadings.push({ id: 'sec-all-articles', title: 'All articles in this chapter' });
  } else if (isIndexResources) {
    tocHeadings.push({ id: 'sec-gen-refs', title: 'General references' });
    tocHeadings.push({ id: 'sec-works-cited', title: 'Works cited' });
  }

  const renderMobileToc = () => {
    if (tocHeadings.length === 0) return null;
    return (
      <div className="mobile-toc">
        <span className="mobile-toc-label">On this page</span>
        <div className="mobile-toc-chips">
          {tocHeadings.map((item) => (
            <button
              key={item.id}
              type="button"
              className="chip"
              onClick={() => scrollToSection(item.id, item.title, 'toc_mobile')}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      <Header
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        onSubmitSearch={handleSearchSubmit}
        onToggleMenu={handleToggleMenu}
        onOpenInfo={() => setInfoOpen(true)}
      />

      <InfoModal isOpen={infoOpen} onClose={() => setInfoOpen(false)} onOpenPrivacy={openPrivacy} />
      <PrivacyModal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} onChoice={() => setAskConsent(false)} />
      {askConsent && !privacyOpen && (
        <ConsentBanner onDone={() => setAskConsent(false)} onOpenPrivacy={openPrivacy} />
      )}

      <div
        className="scrim"
        onClick={() => {
          setNavOpen(false);
          trackSectionToggle({
            sectionLevel: 'contents_drawer',
            sectionId: 'contents_drawer',
            sectionTitle: 'Contents Menu Drawer',
            action: 'collapse',
          });
        }}
      />

      <div className="shell">
        <Sidebar
          introParts={bookData.introParts}
          chapters={bookData.chapters}
          currentHash={currentHash}
          onNavigate={() => setNavOpen(false)}
        />

        <div className={`content ${!isHome && tocHeadings.length > 0 ? 'has-toc' : ''}`}>
          <div className="col">
            <main>
              {/* 1. HOME VIEW */}
              {isHome && (
                <>
                  <section className="hero">
                    <h1>{bookData.meta.title}</h1>
                    <p className="eyebrow">Cluster Labs · First draft, {bookData.meta.year}</p>
                    <img
                      className="diagram"
                      alt="Three systems diagram"
                      src="/three-systems-diagram.png"
                    />
                    <p className="sub">{bookData.meta.subtitle}</p>
                    <p className="blurb">{bookData.aboutThisBookSnippet}</p>
                  </section>
                  <div className="systems">
                    {bookData.chapters.map((ch) => (
                      <a
                        key={ch.id}
                        className="sys"
                        href={toPath(ch.id)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'home_chapter_card',
                            targetType: 'chapter',
                            targetId: ch.id,
                            targetTitle: ch.title,
                          })
                        }
                      >
                        <span className="num">Chapter {ch.chapterNum}</span>
                        <h3>{ch.title}</h3>
                        <p>{ch.strap}</p>
                        <span className="meta">
                          <span>
                            {ch.subChapters.length} sub-chapters · {ch.articlesCount} articles
                          </span>
                          <span aria-hidden="true">→</span>
                        </span>
                      </a>
                    ))}
                  </div>
                </>
              )}

              {/* 2. INTRODUCTION PART VIEW */}
              {currentIntroPart && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: currentIntroPart.id,
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <a
                      href={toPath('intro-foreword')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'intro',
                          targetId: 'intro-foreword',
                          targetTitle: 'Introduction',
                          parentSection: currentIntroPart.id,
                        })
                      }
                    >
                      Introduction
                    </a>
                    <span>›</span>
                    <b>{currentIntroPart.title}</b>
                    <span className="pos">
                      Part {currentIntroPart.partNum} of {bookData.introParts.length}
                    </span>
                  </div>

                  <h1>{currentIntroPart.title}</h1>

                  {renderMobileToc()}

                  {currentIntroPart.id === 'intro-foreword' ? (
                    <>
                      <img
                        className="basmala logo-dark"
                        alt="Basmala calligraphy"
                        src="/calligraphy.png"
                      />
                      <div className="foreword">
                        {currentIntroPart.blocks.map((blk, idx) => (
                          <BlockRenderer key={idx} block={blk} />
                        ))}
                      </div>
                    </>
                  ) : (
                    currentIntroPart.blocks.map((blk, idx) => (
                      <BlockRenderer key={idx} block={blk} />
                    ))
                  )}

                  <OtherLanguages title={currentIntroPart.title} pageId={currentIntroPart.id} />

                  <nav className="pager">
                    {currentIntroPart.prevId ? (
                      <a
                        className="prev"
                        href={toPath(currentIntroPart.prevId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'intro',
                            targetId: currentIntroPart.prevId!,
                            targetTitle: currentIntroPart.prevTitle || 'Previous part',
                            direction: 'previous',
                            parentSection: currentIntroPart.id,
                          })
                        }
                      >
                        <small>← Previous part</small>
                        {currentIntroPart.prevTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                    <a
                      className="up"
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'pager',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Home',
                          direction: 'up',
                          parentSection: currentIntroPart.id,
                        })
                      }
                    >
                      <small>↑ Up</small>
                      Home
                    </a>
                    {currentIntroPart.nextId ? (
                      <a
                        className="next"
                        href={toPath(currentIntroPart.nextId)}
                        onClick={() => {
                          const nextId = currentIntroPart.nextId!;
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: nextId.startsWith('c-') ? 'chapter' : 'intro',
                            targetId: nextId,
                            targetTitle: currentIntroPart.nextTitle || 'Next part',
                            direction: 'next',
                            parentSection: currentIntroPart.id,
                          });
                        }}
                      >
                        <small>Next part →</small>
                        {currentIntroPart.nextTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                  </nav>
                </>
              )}

              {/* 3. CHAPTER VIEW */}
              {currentChapter && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: currentChapter.id,
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <b>{currentChapter.title}</b>
                    <span className="pos">Chapter {currentChapter.chapterNum} of 3</span>
                  </div>

                  <h1>{currentChapter.title}</h1>
                  <p className="question">{currentChapter.strap}</p>

                  {renderMobileToc()}

                  {currentChapter.sections.map((sec) => (
                    <div key={sec.id}>
                      <h2 id={sec.id}>{sec.title}</h2>
                      {sec.blocks.map((blk, idx) => (
                        <BlockRenderer key={idx} block={blk} />
                      ))}

                      {sec.title.toLowerCase() === 'overview' && (
                        <div className="tablewrap">
                          <table>
                            <thead>
                              <tr>
                                <th>Sub-chapter</th>
                                <th>Asks</th>
                                <th>Articles</th>
                              </tr>
                            </thead>
                            <tbody>
                              {currentChapter.subChapters.map((sub) => (
                                <tr key={sub.id}>
                                  <td>
                                    <a
                                      href={toPath(sub.id)}
                                      onClick={() =>
                                        trackNavigationClick({
                                          navSource: 'chapter_table',
                                          targetType: 'subchapter',
                                          targetId: sub.id,
                                          targetTitle: sub.title,
                                          parentSection: currentChapter.title,
                                        })
                                      }
                                    >
                                      {sub.title}
                                    </a>
                                  </td>
                                  <td>{sub.question}</td>
                                  <td>{sub.articles.length}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}

                  {currentChapter.keywords.length > 0 && (
                    <>
                      <h2 id="sec-keywords">Keywords</h2>
                      <div className="chips">
                        {currentChapter.keywords.map((kw) => (
                          <button
                            key={kw}
                            type="button"
                            className="chip"
                            onClick={() => handleKeywordSearch(kw, currentChapter.id)}
                          >
                            {kw}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <h2 id="sec-all-articles">All articles in this chapter</h2>
                  {currentChapter.subChapters.map((sub) => (
                    <p key={sub.id} className="sublist">
                      <b>
                        <a
                          href={toPath(sub.id)}
                          onClick={() =>
                            trackNavigationClick({
                              navSource: 'chapter_article_list',
                              targetType: 'subchapter',
                              targetId: sub.id,
                              targetTitle: sub.title,
                              parentSection: currentChapter.title,
                            })
                          }
                        >
                          {sub.title}:
                        </a>
                      </b>{' '}
                      {sub.articles.map((art, aIdx) => (
                        <span key={art.id}>
                          {aIdx > 0 && ', '}
                          <a
                            href={toPath(art.id)}
                            onClick={() =>
                              trackNavigationClick({
                                navSource: 'chapter_article_list',
                                targetType: 'article',
                                targetId: art.id,
                                targetTitle: art.title,
                                parentSection: `${currentChapter.title} > ${sub.title}`,
                              })
                            }
                          >
                            {art.title}
                          </a>
                        </span>
                      ))}
                    </p>
                  ))}

                  <OtherLanguages title={currentChapter.title} pageId={currentChapter.id} />

                  <nav className="pager">
                    {currentChapter.prevId ? (
                      <a
                        className="prev"
                        href={toPath(currentChapter.prevId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'chapter',
                            targetId: currentChapter.prevId!,
                            targetTitle: currentChapter.prevTitle || 'Previous chapter',
                            direction: 'previous',
                            parentSection: currentChapter.id,
                          })
                        }
                      >
                        <small>← Previous chapter</small>
                        {currentChapter.prevTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                    <a
                      className="up"
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'pager',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Home',
                          direction: 'up',
                          parentSection: currentChapter.id,
                        })
                      }
                    >
                      <small>↑ Up</small>
                      Home
                    </a>
                    {currentChapter.nextId ? (
                      <a
                        className="next"
                        href={toPath(currentChapter.nextId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'chapter',
                            targetId: currentChapter.nextId!,
                            targetTitle: currentChapter.nextTitle || 'Next chapter',
                            direction: 'next',
                            parentSection: currentChapter.id,
                          })
                        }
                      >
                        <small>Next chapter →</small>
                        {currentChapter.nextTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                  </nav>
                </>
              )}

              {/* 4. SUB-CHAPTER VIEW */}
              {currentSubChapter && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: currentSubChapter.id,
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <a
                      href={toPath(currentSubChapter.chapterId)}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'chapter',
                          targetId: currentSubChapter.chapterId,
                          targetTitle: currentSubChapter.chapterTitle,
                          parentSection: currentSubChapter.id,
                        })
                      }
                    >
                      {currentSubChapter.chapterTitle}
                    </a>
                    <span>›</span>
                    <b>{currentSubChapter.title}</b>
                    <span className="pos">
                      Sub-chapter {currentSubChapter.subChapterNum} of{' '}
                      {currentSubChapter.totalInChapter}
                    </span>
                  </div>

                  <h1>{currentSubChapter.title}</h1>
                  <p className="question">{currentSubChapter.question}</p>

                  {renderMobileToc()}

                  {currentSubChapter.sections.map((sec) => (
                    <div key={sec.id}>
                      <h2 id={sec.id}>{sec.title}</h2>
                      {sec.blocks.map((blk, idx) => (
                        <BlockRenderer key={idx} block={blk} />
                      ))}
                    </div>
                  ))}

                  <h2 id="sec-sub-articles">Articles in this sub-chapter</h2>
                  <div className="tablewrap">
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Article</th>
                          <th>The question it answers</th>
                        </tr>
                      </thead>
                      <tbody>
                        {currentSubChapter.articles.map((art, idx) => (
                          <tr key={art.id}>
                            <td>{idx + 1}</td>
                            <td>
                              <a
                                href={toPath(art.id)}
                                onClick={() =>
                                  trackNavigationClick({
                                    navSource: 'subchapter_table',
                                    targetType: 'article',
                                    targetId: art.id,
                                    targetTitle: art.title,
                                    parentSection: currentSubChapter.title,
                                  })
                                }
                              >
                                {art.title}
                              </a>
                            </td>
                            <td>{art.question}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {currentSubChapter.keywords.length > 0 && (
                    <>
                      <h2 id="sec-keywords">Keywords</h2>
                      <div className="chips">
                        {currentSubChapter.keywords.map((kw) => (
                          <button
                            key={kw}
                            type="button"
                            className="chip"
                            onClick={() => handleKeywordSearch(kw, currentSubChapter.id)}
                          >
                            {kw}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <OtherLanguages title={currentSubChapter.title} pageId={currentSubChapter.id} />

                  <nav className="pager">
                    {currentSubChapter.prevId ? (
                      <a
                        className="prev"
                        href={toPath(currentSubChapter.prevId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'subchapter',
                            targetId: currentSubChapter.prevId!,
                            targetTitle: currentSubChapter.prevTitle || 'Previous sub-chapter',
                            direction: 'previous',
                            parentSection: currentSubChapter.id,
                          })
                        }
                      >
                        <small>← Previous sub-chapter</small>
                        {currentSubChapter.prevTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                    <a
                      className="up"
                      href={toPath(currentSubChapter.chapterId)}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'pager',
                          targetType: 'chapter',
                          targetId: currentSubChapter.chapterId,
                          targetTitle: currentSubChapter.chapterTitle,
                          direction: 'up',
                          parentSection: currentSubChapter.id,
                        })
                      }
                    >
                      <small>↑ Up</small>
                      {currentSubChapter.chapterTitle}
                    </a>
                    {currentSubChapter.nextId ? (
                      <a
                        className="next"
                        href={toPath(currentSubChapter.nextId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'subchapter',
                            targetId: currentSubChapter.nextId!,
                            targetTitle: currentSubChapter.nextTitle || 'Next sub-chapter',
                            direction: 'next',
                            parentSection: currentSubChapter.id,
                          })
                        }
                      >
                        <small>Next sub-chapter →</small>
                        {currentSubChapter.nextTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                  </nav>
                </>
              )}

              {/* 5. ARTICLE VIEW */}
              {currentArticle && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: currentArticle.id,
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <a
                      href={toPath(currentArticle.chapterId)}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'chapter',
                          targetId: currentArticle.chapterId,
                          targetTitle: currentArticle.chapterTitle,
                          parentSection: currentArticle.id,
                        })
                      }
                    >
                      {currentArticle.chapterTitle}
                    </a>
                    <span>›</span>
                    <a
                      href={toPath(currentArticle.subChapterId)}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'subchapter',
                          targetId: currentArticle.subChapterId,
                          targetTitle: currentArticle.subChapterTitle,
                          parentSection: currentArticle.id,
                        })
                      }
                    >
                      {currentArticle.subChapterTitle}
                    </a>
                    <span>›</span>
                    <b>{currentArticle.title}</b>
                    <span className="pos">
                      Article {currentArticle.articleNum} of {currentArticle.totalInSubChapter}
                    </span>
                  </div>

                  <h1>{currentArticle.title}</h1>
                  <p className="question">{currentArticle.question}</p>

                  <div className="tools">
                    <button type="button" onClick={() => handleCopyMarkdown(currentArticle)}>
                      Copy article as Markdown
                    </button>
                    <button type="button" onClick={() => handleDownloadMarkdown(currentArticle)}>
                      Download .md
                    </button>
                    <span className="status" role="status">
                      {exportStatus}
                    </span>
                  </div>

                  {renderMobileToc()}

                  <p className="lead">{currentArticle.lead}</p>

                  {currentArticle.sections.map((sec) => (
                    <div key={sec.id}>
                      <h2 id={sec.id}>{sec.title}</h2>
                      {sec.blocks.map((blk, idx) => (
                        <BlockRenderer key={idx} block={blk} />
                      ))}
                    </div>
                  ))}
                  <span id="article-end" aria-hidden="true" />

                  {currentArticle.terms.length > 0 && (
                    <>
                      <h2 id="sec-search-terms">Search terms</h2>
                      <div className="chips">
                        {currentArticle.terms.map((term) => (
                          <button
                            key={term}
                            type="button"
                            className="chip"
                            onClick={() => handleKeywordSearch(term, currentArticle.id)}
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <OtherLanguages title={currentArticle.title} />

                  <nav className="pager">
                    {currentArticle.prevId ? (
                      <a
                        className="prev"
                        href={toPath(currentArticle.prevId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'article',
                            targetId: currentArticle.prevId!,
                            targetTitle: currentArticle.prevTitle || 'Previous article',
                            direction: 'previous',
                            parentSection: currentArticle.id,
                          })
                        }
                      >
                        <small>← Previous article</small>
                        {currentArticle.prevTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                    <a
                      className="up"
                      href={toPath(currentArticle.subChapterId)}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'pager',
                          targetType: 'subchapter',
                          targetId: currentArticle.subChapterId,
                          targetTitle: currentArticle.subChapterTitle,
                          direction: 'up',
                          parentSection: currentArticle.id,
                        })
                      }
                    >
                      <small>↑ Up</small>
                      {currentArticle.subChapterTitle}
                    </a>
                    {currentArticle.nextId ? (
                      <a
                        className="next"
                        href={toPath(currentArticle.nextId)}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'pager',
                            targetType: 'article',
                            targetId: currentArticle.nextId!,
                            targetTitle: currentArticle.nextTitle || 'Next article',
                            direction: 'next',
                            parentSection: currentArticle.id,
                          })
                        }
                      >
                        <small>Next article →</small>
                        {currentArticle.nextTitle}
                      </a>
                    ) : (
                      <span />
                    )}
                  </nav>
                </>
              )}

              {/* 6. INDEX ARTICLES A-Z VIEW */}
              {isIndexAZ && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: 'index-az',
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <b>Articles, A to Z</b>
                  </div>

                  <h1>Articles, A to Z</h1>

                  <div className="letters">
                    {bookData.articlesAZ.map((g) => (
                      <button
                        key={g.letter}
                        type="button"
                        onClick={() => {
                          trackButtonClick('index_letter_jump', {
                            letter: g.letter,
                            index_page: 'articles_az',
                          });
                          scrollToSection(`letter-${g.letter}`);
                        }}
                      >
                        {g.letter}
                      </button>
                    ))}
                  </div>

                  <div className="cols">
                    {bookData.articlesAZ.map((g) => (
                      <div
                        key={g.letter}
                        id={`letter-${g.letter}`}
                        style={{ breakInside: 'avoid', marginBottom: 28 }}
                      >
                        <h2 style={{ marginTop: 0 }}>{g.letter}</h2>
                        <ul>
                          {g.articles.map((art) => (
                            <li key={art.id}>
                              <a
                                href={toPath(art.id)}
                                onClick={() =>
                                  trackNavigationClick({
                                    navSource: 'index_az',
                                    targetType: 'article',
                                    targetId: art.id,
                                    targetTitle: art.title,
                                    parentSection: `Letter ${g.letter}`,
                                  })
                                }
                              >
                                {art.title}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* 7. INDEX KEYWORDS VIEW */}
              {isIndexKeywords && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: 'index-keywords',
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <b>Keywords</b>
                  </div>

                  <h1>Keywords</h1>

                  <input
                    className="filter"
                    type="search"
                    placeholder="Filter keywords"
                    aria-label="Filter keywords"
                    value={keywordFilter}
                    onChange={(e) => setKeywordFilter(e.target.value)}
                  />

                  {bookData.keywordsIndex
                    .filter((kw) =>
                      kw.term.toLowerCase().includes(keywordFilter.toLowerCase().trim())
                    )
                    .map((kw) => (
                      <div key={kw.term} className="kw">
                        <b>{kw.term}</b> —{' '}
                        {kw.articles.map((art, idx) => (
                          <span key={art.id}>
                            {idx > 0 && ', '}
                            <a
                              href={toPath(art.id)}
                              onClick={() =>
                                trackNavigationClick({
                                  navSource: 'index_keywords',
                                  targetType: 'article',
                                  targetId: art.id,
                                  targetTitle: art.title,
                                  parentSection: kw.term,
                                })
                              }
                            >
                              {art.title}
                            </a>
                          </span>
                        ))}
                      </div>
                    ))}
                </>
              )}

              {/* 8. INDEX RESOURCES VIEW */}
              {isIndexResources && (() => {
                const cleanFilter = resourceFilter.toLowerCase().trim();
                const filteredGenRefs = bookData.generalReferences.filter((ref) =>
                  ref.toLowerCase().includes(cleanFilter)
                );
                const filteredCitedWorks = bookData.citedWorks.filter((w) =>
                  w.text.toLowerCase().includes(cleanFilter)
                );

                const letterMap = new Map<string, typeof filteredCitedWorks>();
                for (const w of filteredCitedWorks) {
                  const fl = w.firstLetter || '#';
                  if (!letterMap.has(fl)) {
                    letterMap.set(fl, []);
                  }
                  letterMap.get(fl)!.push(w);
                }

                const letterGroups = Array.from(letterMap.entries())
                  .map(([letter, works]) => ({ letter, works }))
                  .sort((a, b) => a.letter.localeCompare(b.letter));

                return (
                  <>
                    <div className="crumbs">
                      <a
                        href={toPath('home')}
                        onClick={() =>
                          trackNavigationClick({
                            navSource: 'breadcrumb',
                            targetType: 'home',
                            targetId: 'home',
                            targetTitle: 'Reading a Site',
                            parentSection: 'index-resources',
                          })
                        }
                      >
                        Reading a Site
                      </a>
                      <span>›</span>
                      <b>Resources</b>
                    </div>

                    <h1>Resources</h1>

                    {renderMobileToc()}

                    <input
                      className="filter"
                      type="search"
                      placeholder="Filter resources"
                      aria-label="Filter resources"
                      value={resourceFilter}
                      onChange={(e) => setResourceFilter(e.target.value)}
                    />

                    <div className="letters">
                      {letterGroups.map((g) => (
                        <button
                          key={g.letter}
                          type="button"
                          onClick={() => {
                            trackButtonClick('index_letter_jump', {
                              letter: g.letter,
                              index_page: 'resources',
                            });
                            scrollToSection(`res-letter-${g.letter}`);
                          }}
                        >
                          {g.letter}
                        </button>
                      ))}
                    </div>

                    <h2 id="sec-gen-refs">General references on reading a site</h2>
                    <ul>
                      {filteredGenRefs.map((ref, idx) => (
                        <li key={idx}>{ref}</li>
                      ))}
                    </ul>

                    <h2 id="sec-works-cited">Works cited in the articles</h2>
                    {letterGroups.map((g) => (
                      <div key={g.letter} id={`res-letter-${g.letter}`}>
                        <h3>{g.letter}</h3>
                        {g.works.map((w, idx) => (
                          <div key={idx} className="res">
                            <div>{w.text}</div>
                            <span className="cited">
                              Cited in:{' '}
                              {w.articles.map((art, aIdx) => (
                                <span key={art.id}>
                                  {aIdx > 0 && ', '}
                                  <a
                                    href={toPath(art.id)}
                                    onClick={() =>
                                      trackNavigationClick({
                                        navSource: 'index_resources',
                                        targetType: 'article',
                                        targetId: art.id,
                                        targetTitle: art.title,
                                        parentSection: w.text.slice(0, 80),
                                      })
                                    }
                                  >
                                    {art.title}
                                  </a>
                                </span>
                              ))}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </>
                );
              })()}

              {/* 9. SEARCH RESULTS VIEW */}
              {isSearchResults && (
                <>
                  <div className="crumbs">
                    <a
                      href={toPath('home')}
                      onClick={() =>
                        trackNavigationClick({
                          navSource: 'breadcrumb',
                          targetType: 'home',
                          targetId: 'home',
                          targetTitle: 'Reading a Site',
                          parentSection: 'search-results',
                        })
                      }
                    >
                      Reading a Site
                    </a>
                    <span>›</span>
                    <b>Search results</b>
                  </div>

                  <h1>Search results</h1>

                  {searchQuery.trim().length < 2 ? (
                    <p>Type two or more letters in the search box to find matching articles.</p>
                  ) : searchResults.length === 0 ? (
                    <p>No articles found matching &ldquo;{searchQuery}&rdquo;.</p>
                  ) : (
                    searchResults.map(({ art, excerpt }) => (
                      <div key={art.id} className="result">
                        <a
                          className="t"
                          href={toPath(art.id)}
                          onClick={() =>
                            trackNavigationClick({
                              navSource: 'search_results',
                              targetType: 'article',
                              targetId: art.id,
                              targetTitle: art.title,
                              parentSection: searchQuery.trim(),
                            })
                          }
                        >
                          {art.title}
                        </a>
                        <div className="where">
                          {art.chapterTitle} › {art.subChapterTitle}
                        </div>
                        <p dangerouslySetInnerHTML={{ __html: excerpt }} />
                      </div>
                    ))
                  )}
                </>
              )}

              {/* 10. UNMATCHED NOT FOUND VIEW */}
              {!isHome &&
                !currentIntroPart &&
                !currentChapter &&
                !currentSubChapter &&
                !currentArticle &&
                !isIndexAZ &&
                !isIndexKeywords &&
                !isIndexResources &&
                !isSearchResults && (
                  <>
                    <div className="crumbs">
                      <a href={toPath('home')}>Reading a Site</a>
                      <span>›</span>
                      <b>Page not found</b>
                    </div>
                    <h1>Page not found</h1>
                    <p>
                      The page requested (<code>{currentHash}</code>) could not be found. Return to{' '}
                      <a href={toPath('home')}>Home</a> or browse the <a href={toPath('index-az')}>Articles A to Z</a>
                      .
                    </p>
                  </>
                )}
            </main>

            <Footer meta={bookData.meta} />
          </div>

          {/* Right column: "On this page" TOC */}
          {!isHome && tocHeadings.length > 0 && (
            <aside className="toc" aria-label="On this page">
              <div className="cap">On this page</div>
              {tocHeadings.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id, item.title, 'toc_desktop')}
                >
                  {item.title}
                </button>
              ))}
            </aside>
          )}
        </div>
      </div>
    </>
  );
}
