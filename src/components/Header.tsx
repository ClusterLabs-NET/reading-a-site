import React, { useEffect, useRef } from 'react';
import { toPath } from '../routes';
import LanguageMenu from './LanguageMenu';
import { trackButtonClick, trackNavigationClick } from '../utils/analytics';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onToggleMenu: () => void;
  onSubmitSearch: (e: React.FormEvent) => void;
  onOpenInfo: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  searchQuery,
  onSearchChange,
  onToggleMenu,
  onSubmitSearch,
  onOpenInfo,
}) => {
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const syncHeaderHeight = () => {
      const height = el.offsetHeight;
      if (height > 0) {
        document.documentElement.style.setProperty('--bar', `${height}px`);
      }
    };

    syncHeaderHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncHeaderHeight);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', syncHeaderHeight);
    return () => window.removeEventListener('resize', syncHeaderHeight);
  }, []);

  return (
    <header ref={headerRef} className="bar">
      {/* Mobile & Pad Top Header: Cluster Labs logo on left, 'i' button on far right */}
      <div className="bar-mobile-top">
        <a
          href="https://clusterlabs.net"
          target="_blank"
          rel="noopener noreferrer"
          title="Visit Cluster Labs (clusterlabs.net)"
          className="mobile-logo-link"
          onClick={() => trackButtonClick('visit_clusterlabs', { source: 'header_mobile_pad' })}
        >
          <img className="logo-dark" alt="Cluster Labs" src="/cluster-labs-logo.png" />
        </a>
        <span className="mobile-top-actions">
          <LanguageMenu />
        <button
          type="button"
          className="info-btn"
          aria-label="About this project"
          title="About this project"
          onClick={() => {
            trackButtonClick('open_project_documentation', { source: 'header_mobile_pad' });
            onOpenInfo();
          }}
        >
          i
        </button>
        </span>
      </div>

      {/* Second Header on Mobile/Pad (inline via display:contents on Desktop) */}
      <div className="bar-second-row">
        <div className="bar-main-row">
          <button
            className="menu"
            type="button"
            onClick={onToggleMenu}
            aria-label="Toggle contents menu"
            title="Contents"
          >
            <span className="menu-icon" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </button>

          <div className="brand">
            <a
              href="https://clusterlabs.net"
              target="_blank"
              rel="noopener noreferrer"
              title="Visit Cluster Labs (clusterlabs.net)"
              className="desktop-logo-link desktop-only"
              onClick={() => trackButtonClick('visit_clusterlabs', { source: 'header_desktop' })}
            >
              <img className="logo-dark" alt="Cluster Labs" src="/cluster-labs-logo.png" />
            </a>
            <span className="sep desktop-sep desktop-only" />
            <a
              className="name"
              href={toPath('home')}
              title="Reading a Site - Home"
              onClick={() =>
                trackNavigationClick({
                  navSource: 'header_brand',
                  targetType: 'home',
                  targetId: 'home',
                  targetTitle: 'Reading a Site',
                })
              }
            >
              Reading a Site
            </a>
          </div>
        </div>

        <form className="searchbox" role="search" onSubmit={onSubmitSearch}>
          <input
            type="search"
            placeholder="Search articles"
            aria-label="Search articles"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </form>
      </div>

      {/* Desktop info button on far right (hidden on mobile/pad) */}
      <div className="bar-actions desktop-actions">
        <LanguageMenu />
        <button
          type="button"
          className="info-btn"
          aria-label="About this project"
          title="About this project"
          onClick={() => {
            trackButtonClick('open_project_documentation', { source: 'header_desktop' });
            onOpenInfo();
          }}
        >
          i
        </button>
      </div>
    </header>
  );
};
