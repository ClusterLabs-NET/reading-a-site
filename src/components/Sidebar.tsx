import React, { useEffect, useState } from 'react';
import { toPath } from '../routes';
import { Chapter, IntroPart } from '../types';
import { trackNavigationClick, trackSectionToggle } from '../utils/analytics';

interface SidebarProps {
  introParts: IntroPart[];
  chapters: Chapter[];
  currentHash: string;
  onNavigate: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  introParts,
  chapters,
  currentHash,
  onNavigate,
}) => {
  const [introOpen, setIntroOpen] = useState(false);
  const [openChapters, setOpenChapters] = useState<Record<string, boolean>>({});
  const [openSubChapters, setOpenSubChapters] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (currentHash.startsWith('#intro-')) {
      setIntroOpen(true);
    }

    for (const ch of chapters) {
      const isCurrentChapter = currentHash === `#${ch.id}`;
      let hasMatchingSub = false;

      for (const sub of ch.subChapters) {
        const isCurrentSub = currentHash === `#${sub.id}`;
        const hasMatchingArticle = sub.articles.some((a) => currentHash === `#${a.id}`);

        if (isCurrentSub || hasMatchingArticle) {
          hasMatchingSub = true;
          setOpenSubChapters((prev) => ({ ...prev, [sub.id]: true }));
        }
      }

      if (isCurrentChapter || hasMatchingSub) {
        setOpenChapters((prev) => ({ ...prev, [ch.id]: true }));
      }
    }
  }, [currentHash, chapters]);

  const isCurrent = (hash: string) => currentHash === hash;

  const handleSummaryClick = (
    e: React.MouseEvent<HTMLElement>,
    params: {
      sectionLevel: 'introduction' | 'chapter' | 'subchapter';
      sectionId: string;
      sectionTitle: string;
      parentChapter?: string;
    }
  ) => {
    const detailsEl = e.currentTarget.parentElement as HTMLDetailsElement | null;
    const willExpand = detailsEl ? !detailsEl.open : true;
    trackSectionToggle({
      ...params,
      action: willExpand ? 'expand' : 'collapse',
    });
  };

  return (
    <nav className="side" aria-label="Contents">
      <a
        className={`top ${isCurrent('#home') || isCurrent('') ? 'on' : ''}`}
        href={toPath('home')}
        onClick={() => {
          trackNavigationClick({
            navSource: 'sidebar',
            targetType: 'home',
            targetId: 'home',
            targetTitle: 'Home',
          });
          onNavigate();
        }}
      >
        Home
      </a>

      <details
        open={introOpen}
        onToggle={(e) => {
          if (e.target !== e.currentTarget) return;
          setIntroOpen((e.currentTarget as HTMLDetailsElement).open);
        }}
      >
        <summary
          onClick={(e) =>
            handleSummaryClick(e, {
              sectionLevel: 'introduction',
              sectionId: 'introduction',
              sectionTitle: 'Introduction',
            })
          }
        >
          Introduction
        </summary>
        <div className="arts">
          {introParts.map((part) => (
            <a
              key={part.id}
              className={isCurrent(`#${part.id}`) ? 'on' : ''}
              href={toPath(part.id)}
              onClick={() => {
                trackNavigationClick({
                  navSource: 'sidebar',
                  targetType: 'intro',
                  targetId: part.id,
                  targetTitle: part.title,
                  parentSection: 'Introduction',
                });
                onNavigate();
              }}
            >
              {part.title}
            </a>
          ))}
        </div>
      </details>

      <div className="cap">The three systems</div>

      {chapters.map((ch) => (
        <details
          key={ch.id}
          open={!!openChapters[ch.id]}
          onToggle={(e) => {
            if (e.target !== e.currentTarget) return;
            const isOpen = (e.currentTarget as HTMLDetailsElement).open;
            setOpenChapters((prev) => ({ ...prev, [ch.id]: isOpen }));
          }}
        >
          <summary
            onClick={(e) =>
              handleSummaryClick(e, {
                sectionLevel: 'chapter',
                sectionId: ch.id,
                sectionTitle: ch.title,
              })
            }
          >
            {ch.title}
          </summary>
          <a
            className={isCurrent(`#${ch.id}`) ? 'on' : ''}
            href={toPath(ch.id)}
            style={{ marginLeft: 22 }}
            onClick={() => {
              trackNavigationClick({
                navSource: 'sidebar',
                targetType: 'chapter',
                targetId: ch.id,
                targetTitle: `Overview of ${ch.title}`,
                parentSection: ch.title,
              });
              onNavigate();
            }}
          >
            Overview of {ch.title}
          </a>
          {ch.subChapters.map((sub) => (
            <details
              key={sub.id}
              open={!!openSubChapters[sub.id]}
              onToggle={(e) => {
                e.stopPropagation();
                if (e.target !== e.currentTarget) return;
                const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                setOpenSubChapters((prev) => ({ ...prev, [sub.id]: isOpen }));
              }}
            >
              <summary
                onClick={(e) =>
                  handleSummaryClick(e, {
                    sectionLevel: 'subchapter',
                    sectionId: sub.id,
                    sectionTitle: sub.title,
                    parentChapter: ch.title,
                  })
                }
              >
                {sub.title} <span className="count">{sub.articles.length}</span>
              </summary>
              <div className="arts">
                <a
                  className={isCurrent(`#${sub.id}`) ? 'on' : ''}
                  href={toPath(sub.id)}
                  onClick={() => {
                    trackNavigationClick({
                      navSource: 'sidebar',
                      targetType: 'subchapter',
                      targetId: sub.id,
                      targetTitle: `Overview of ${sub.title}`,
                      parentSection: ch.title,
                    });
                    onNavigate();
                  }}
                >
                  Overview of {sub.title}
                </a>
                {sub.articles.map((art) => (
                  <a
                    key={art.id}
                    className={isCurrent(`#${art.id}`) ? 'on' : ''}
                    href={toPath(art.id)}
                    onClick={() => {
                      trackNavigationClick({
                        navSource: 'sidebar',
                        targetType: 'article',
                        targetId: art.id,
                        targetTitle: art.title,
                        parentSection: `${ch.title} > ${sub.title}`,
                      });
                      onNavigate();
                    }}
                  >
                    {art.title}
                  </a>
                ))}
              </div>
            </details>
          ))}
        </details>
      ))}

      <div className="cap">Indexes</div>
      <a
        className={isCurrent('#index-az') ? 'on' : ''}
        href={toPath('index-az')}
        onClick={() => {
          trackNavigationClick({
            navSource: 'sidebar',
            targetType: 'index',
            targetId: 'index-az',
            targetTitle: 'Articles, A to Z',
          });
          onNavigate();
        }}
      >
        Articles, A to Z
      </a>
      <a
        className={isCurrent('#index-keywords') ? 'on' : ''}
        href={toPath('index-keywords')}
        onClick={() => {
          trackNavigationClick({
            navSource: 'sidebar',
            targetType: 'index',
            targetId: 'index-keywords',
            targetTitle: 'Keywords',
          });
          onNavigate();
        }}
      >
        Keywords
      </a>
      <a
        className={isCurrent('#index-resources') ? 'on' : ''}
        href={toPath('index-resources')}
        onClick={() => {
          trackNavigationClick({
            navSource: 'sidebar',
            targetType: 'index',
            targetId: 'index-resources',
            targetTitle: 'Resources',
          });
          onNavigate();
        }}
      >
        Resources
      </a>
    </nav>
  );
};
