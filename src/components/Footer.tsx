import React from 'react';
import { toPath } from '../routes';
import { Frontmatter } from '../types';
import { trackNavigationClick } from '../utils/analytics';

export const Footer: React.FC<{
  meta: Frontmatter;
}> = ({ meta }) => {
  return (
    <footer className="foot">
      <p className="rights">© {meta.year} Cluster Labs. All rights reserved.</p>
      <p>
        {meta.title}: {meta.subtitle}. First draft. Compiled with the help of language models; the reading lists are not yet verified.{' '}
        <a
          href={toPath('intro-how-this-book-was-made')}
          onClick={() =>
            trackNavigationClick({
              navSource: 'footer',
              targetType: 'intro',
              targetId: 'intro-about-this-book',
              targetTitle: 'How this book was made',
            })
          }
        >
          How this book was made
        </a>
        .
      </p>
      <p className="links">
        <a
          href={toPath('home')}
          onClick={() =>
            trackNavigationClick({
              navSource: 'footer',
              targetType: 'home',
              targetId: 'home',
              targetTitle: 'Home',
            })
          }
        >
          Home
        </a>
        <a
          href={toPath('intro-foreword')}
          onClick={() =>
            trackNavigationClick({
              navSource: 'footer',
              targetType: 'intro',
              targetId: 'intro-foreword',
              targetTitle: 'Introduction',
            })
          }
        >
          Introduction
        </a>
        <a
          href={toPath('index-az')}
          onClick={() =>
            trackNavigationClick({
              navSource: 'footer',
              targetType: 'index',
              targetId: 'index-az',
              targetTitle: 'Articles, A to Z',
            })
          }
        >
          Articles, A to Z
        </a>
        <a
          href={toPath('index-keywords')}
          onClick={() =>
            trackNavigationClick({
              navSource: 'footer',
              targetType: 'index',
              targetId: 'index-keywords',
              targetTitle: 'Keywords',
            })
          }
        >
          Keywords
        </a>
        <a
          href={toPath('index-resources')}
          onClick={() =>
            trackNavigationClick({
              navSource: 'footer',
              targetType: 'index',
              targetId: 'index-resources',
              targetTitle: 'Resources',
            })
          }
        >
          Resources
        </a>
      </p>
    </footer>
  );
};
