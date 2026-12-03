import {
  Block,
  Section,
  Frontmatter,
  IntroPart,
  Article,
  SubChapter,
  Chapter,
  CitedWork,
  KeywordItem,
  ArticlesByLetter,
  BookData,
} from './types';

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseTableBlock(lines: string[]): Block {
  const parseRow = (line: string): string[] => {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    s = s.replace(/\\\|/g, '\u0000');
    return s.split(/\s*\|\s*/).map((c) => c.replace(/\u0000/g, '|').trim());
  };

  const headers = parseRow(lines[0] || '');
  const rows: string[][] = [];
  for (let i = 2; i < lines.length; i++) {
    if (lines[i].trim()) {
      rows.push(parseRow(lines[i]));
    }
  }
  return { type: 'table', headers, rows };
}

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i++;
      continue;
    }

    if (line.startsWith('### ') || line.startsWith('#### ') || line.startsWith('##### ')) {
      const text = line.replace(/^#+\s*/, '').trim();
      blocks.push({ type: 'h3', text });
      i++;
      continue;
    }

    if (line === '![](three-systems-diagram.png)') {
      blocks.push({ type: 'diagram', src: 'three-systems-diagram.png' });
      i++;
      continue;
    }

    if (line.startsWith('~ ')) {
      blocks.push({ type: 'sig', text: line.slice(2).trim() });
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2).trim());
        i++;
      }
      blocks.push({ type: 'quote', text: quoteLines.join(' ') });
      continue;
    }

    if (line.startsWith('- ')) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('- ')) {
        items.push(lines[i].trim().slice(2).trim());
        i++;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    if (line.startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      blocks.push(parseTableBlock(tableLines));
      continue;
    }

    // Paragraph: a single line is one paragraph
    blocks.push({ type: 'p', text: line });
    i++;
  }

  return blocks;
}

function normalizeCitationKey(item: string): { key: string; author: string; firstLetter: string } {
  const match = item.match(/^(.*?)\s*\((\d{4}[a-z]?)\)\s*(.*)$/);
  if (match) {
    const authorRaw = match[1].trim();
    const authorClean = authorRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
    const year = match[2].trim().toLowerCase();
    const titleWords = match[3]
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .join(' ');

    const flMatch = authorRaw.match(/[A-Za-z]/);
    const firstLetter = flMatch ? flMatch[0].toUpperCase() : '#';
    return {
      key: `${authorClean}_${year}_${titleWords}`,
      author: authorRaw,
      firstLetter,
    };
  }

  const fl = item.trim().charAt(0).toUpperCase();
  return {
    key: item.trim().toLowerCase(),
    author: item.trim(),
    firstLetter: /[A-Z]/.test(fl) ? fl : '#',
  };
}

export function parseContent(text: string): BookData {
  const allLines = text.split(/\r?\n/);
  let i = 0;

  // 1. Frontmatter
  const meta: Frontmatter = {
    title: 'Reading A Site',
    subtitle: 'A guidebook for understanding spatial contexts',
    author: 'Zeid Yazid Fuad Al Madi',
    year: '2026',
    publisher: 'Cluster Labs',
  };

  if (allLines[0]?.trim() === '---') {
    i = 1;
    while (i < allLines.length && allLines[i].trim() !== '---') {
      const colon = allLines[i].indexOf(':');
      if (colon !== -1) {
        const key = allLines[i].slice(0, colon).trim().toLowerCase();
        const val = allLines[i].slice(colon + 1).trim();
        if (key in meta) {
          ((meta as unknown) as Record<string, string>)[key] = val;
        }
      }
      i++;
    }
    i++; // skip closing ---
  }

  const introParts: IntroPart[] = [];
  const chapters: Chapter[] = [];
  const subChapters: SubChapter[] = [];
  const articles: Article[] = [];
  const generalReferences: string[] = [];

  let curScope: 'none' | 'intro' | 'chapter' | 'genref' = 'none';

  let curIntroPart: { title: string; lines: string[] } | null = null;
  let curChapter: { title: string; lines: string[] } | null = null;
  let curSubChapter: { title: string; lines: string[] } | null = null;
  let curArticle: { title: string; lines: string[] } | null = null;

  const flushIntroPart = () => {
    if (!curIntroPart) return;
    const slug = slugify(curIntroPart.title);
    introParts.push({
      id: `intro-${slug}`,
      slug,
      title: curIntroPart.title,
      blocks: parseBlocks(curIntroPart.lines),
      partNum: introParts.length + 1,
    });
    curIntroPart = null;
  };

  const flushArticle = () => {
    if (!curArticle || !curChapter || !curSubChapter) return;
    const slug = slugify(curArticle.title);
    const lines = curArticle.lines;

    let question = '';
    let lead = '';
    let terms: string[] = [];

    // Parse sections
    const sections: Section[] = [];
    let curSec: { title: string; lines: string[] } | null = null;

    const flushSec = () => {
      if (curSec) {
        sections.push({
          id: `sec-${slugify(curSec.title)}`,
          title: curSec.title,
          blocks: parseBlocks(curSec.lines),
        });
        curSec = null;
      }
    };

    let seenH4 = false;
    for (const line of lines) {
      if (line.startsWith('#### ')) {
        seenH4 = true;
        flushSec();
        curSec = { title: line.slice(5).trim(), lines: [] };
      } else if (seenH4) {
        if (curSec) curSec.lines.push(line);
      } else {
        // Labelled lines before first H4
        if (line.startsWith('**Question:**')) {
          question = line.slice(13).trim();
        } else if (line.startsWith('**Lead:**')) {
          lead = line.slice(9).trim();
        } else if (line.startsWith('**Search terms:**')) {
          const rawTerms = line.slice(17).trim();
          terms = rawTerms ? rawTerms.split(' · ').map((s) => s.trim()).filter(Boolean) : [];
        }
      }
    }
    flushSec();

    const chapterSlug = slugify(curChapter.title);
    const subSlug = slugify(curSubChapter.title);

    // Build raw markdown representation for copy/download
    let rawMd = `# ${curArticle.title}\n\n`;
    rawMd += `${curChapter.title} › ${curSubChapter.title}\n\n`;
    if (question) rawMd += `*${question}*\n\n`;
    if (lead) rawMd += `${lead}\n\n`;
    for (const sec of sections) {
      rawMd += `## ${sec.title}\n\n`;
      for (const blk of sec.blocks) {
        if (blk.type === 'p') rawMd += `${blk.text}\n\n`;
        else if (blk.type === 'h3') rawMd += `### ${blk.text}\n\n`;
        else if (blk.type === 'sig') rawMd += `~ ${blk.text}\n\n`;
        else if (blk.type === 'quote') rawMd += `> ${blk.text}\n\n`;
        else if (blk.type === 'diagram') rawMd += `![](three-systems-diagram.png)\n\n`;
        else if (blk.type === 'list') {
          rawMd += blk.items.map((it) => `- ${it}`).join('\n') + '\n\n';
        } else if (blk.type === 'table') {
          rawMd += `| ${blk.headers.join(' | ')} |\n`;
          rawMd += `| ${blk.headers.map(() => '---').join(' | ')} |\n`;
          for (const row of blk.rows) {
            rawMd += `| ${row.join(' | ')} |\n`;
          }
          rawMd += '\n';
        }
      }
    }
    rawMd += `## Search terms\n\n${terms.join(' · ')}\n\n`;
    rawMd += `Source: ${meta.title}, Cluster Labs, ${meta.year}.\n`;

    // Flatten text for searching
    let bodyText = '';
    for (const sec of sections) {
      bodyText += sec.title + ' ';
      for (const blk of sec.blocks) {
        if (blk.type === 'p' || blk.type === 'h3' || blk.type === 'quote' || blk.type === 'sig') {
          bodyText += blk.text + ' ';
        } else if (blk.type === 'list') {
          bodyText += blk.items.join(' ') + ' ';
        } else if (blk.type === 'table') {
          bodyText += blk.headers.join(' ') + ' ' + blk.rows.map((r) => r.join(' ')).join(' ') + ' ';
        }
      }
    }

    const art: Article = {
      id: `a-${slug}`,
      slug,
      title: curArticle.title,
      chapterId: `c-${chapterSlug}`,
      chapterTitle: curChapter.title,
      subChapterId: `s-${chapterSlug}-${subSlug}`,
      subChapterTitle: curSubChapter.title,
      question,
      lead,
      terms,
      sections,
      articleNum: 0, // set later
      totalInSubChapter: 0, // set later
      bookArticleIndex: articles.length,
      rawMarkdown: rawMd,
      searchTitle: curArticle.title.toLowerCase(),
      searchTerms: terms.map((t) => t.toLowerCase()),
      searchLeadAndQuestion: `${question} ${lead}`.toLowerCase(),
      searchBody: bodyText.toLowerCase(),
    };

    articles.push(art);
    curArticle = null;
  };

  const flushSubChapter = () => {
    if (!curSubChapter || !curChapter) return;
    flushArticle();
    const chapterSlug = slugify(curChapter.title);
    const subSlug = slugify(curSubChapter.title);
    const lines = curSubChapter.lines;

    let question = '';
    let keywords: string[] = [];
    const sections: Section[] = [];
    let curSec: { title: string; lines: string[] } | null = null;

    const flushSec = () => {
      if (curSec) {
        sections.push({
          id: `sec-${slugify(curSec.title)}`,
          title: curSec.title,
          blocks: parseBlocks(curSec.lines),
        });
        curSec = null;
      }
    };

    let seenH4 = false;
    for (const line of lines) {
      if (line.startsWith('#### ')) {
        seenH4 = true;
        flushSec();
        curSec = { title: line.slice(5).trim(), lines: [] };
      } else if (seenH4) {
        if (curSec) curSec.lines.push(line);
      } else {
        if (line.startsWith('**Question:**')) {
          question = line.slice(13).trim();
        } else if (line.startsWith('**Keywords:**')) {
          const raw = line.slice(13).trim();
          keywords = raw ? raw.split(' · ').map((s) => s.trim()).filter(Boolean) : [];
        }
      }
    }
    flushSec();

    const sub: SubChapter = {
      id: `s-${chapterSlug}-${subSlug}`,
      slug: subSlug,
      title: curSubChapter.title,
      chapterId: `c-${chapterSlug}`,
      chapterTitle: curChapter.title,
      question,
      keywords,
      sections,
      articles: [],
      subChapterNum: 0,
      totalInChapter: 0,
    };
    subChapters.push(sub);
    curSubChapter = null;
  };

  const flushChapter = () => {
    if (!curChapter) return;
    flushSubChapter();
    const slug = slugify(curChapter.title);
    const lines = curChapter.lines;

    let strap = '';
    let keywords: string[] = [];
    const sections: Section[] = [];
    let curSec: { title: string; lines: string[] } | null = null;

    const flushSec = () => {
      if (curSec) {
        sections.push({
          id: `sec-${slugify(curSec.title)}`,
          title: curSec.title,
          blocks: parseBlocks(curSec.lines),
        });
        curSec = null;
      }
    };

    let seenH4 = false;
    for (const line of lines) {
      if (line.startsWith('#### ')) {
        seenH4 = true;
        flushSec();
        curSec = { title: line.slice(5).trim(), lines: [] };
      } else if (seenH4) {
        if (curSec) curSec.lines.push(line);
      } else {
        if (line.startsWith('**Strap:**')) {
          strap = line.slice(10).trim();
        } else if (line.startsWith('**Keywords:**')) {
          const raw = line.slice(13).trim();
          keywords = raw ? raw.split(' · ').map((s) => s.trim()).filter(Boolean) : [];
        }
      }
    }
    flushSec();

    const ch: Chapter = {
      id: `c-${slug}`,
      slug,
      title: curChapter.title,
      strap,
      keywords,
      sections,
      subChapters: [],
      chapterNum: chapters.length + 1,
      articlesCount: 0,
    };
    chapters.push(ch);
    curChapter = null;
  };

  while (i < allLines.length) {
    const line = allLines[i];

    if (line.startsWith('# Introduction')) {
      flushChapter();
      curScope = 'intro';
      i++;
      continue;
    }

    if (line.startsWith('# General references')) {
      flushChapter();
      curScope = 'genref';
      i++;
      continue;
    }

    if (line.startsWith('# ') && curScope !== 'genref') {
      flushChapter();
      curScope = 'chapter';
      curChapter = { title: line.slice(2).trim(), lines: [] };
      i++;
      continue;
    }

    if (curScope === 'intro') {
      if (line.startsWith('## ')) {
        flushIntroPart();
        curIntroPart = { title: line.slice(3).trim(), lines: [] };
      } else if (curIntroPart) {
        curIntroPart.lines.push(line);
      }
      i++;
      continue;
    }

    if (curScope === 'chapter') {
      if (line.startsWith('## ')) {
        flushSubChapter();
        curSubChapter = { title: line.slice(3).trim(), lines: [] };
      } else if (line.startsWith('### ')) {
        flushArticle();
        curArticle = { title: line.slice(4).trim(), lines: [] };
      } else if (curArticle) {
        curArticle.lines.push(line);
      } else if (curSubChapter) {
        curSubChapter.lines.push(line);
      } else if (curChapter) {
        curChapter.lines.push(line);
      }
      i++;
      continue;
    }

    if (curScope === 'genref') {
      if (line.trim().startsWith('- ')) {
        generalReferences.push(line.trim().slice(2).trim());
      }
      i++;
      continue;
    }

    i++;
  }

  flushChapter();
  flushIntroPart();

  // Validate strict counts as requested in instruction A.3:
  // Verify structural counts
  if (
    introParts.length !== 6 ||
    chapters.length !== 3 ||
    subChapters.length !== 21 ||
    articles.length !== 205
  ) {
    throw new Error(
      `Content count mismatch: Expected 6 intro parts, 3 chapters, 21 sub-chapters, and 205 articles. ` +
        `Found: ${introParts.length} intro parts, ${chapters.length} chapters, ${subChapters.length} sub-chapters, and ${articles.length} articles.`
    );
  }

  // Nest sub-chapters into chapters, and articles into sub-chapters
  const subMap = new Map<string, SubChapter>();
  for (const s of subChapters) {
    subMap.set(s.id, s);
  }

  for (const a of articles) {
    const s = subMap.get(a.subChapterId);
    if (s) {
      s.articles.push(a);
    }
  }

  const chMap = new Map<string, Chapter>();
  for (const c of chapters) {
    chMap.set(c.id, c);
  }

  for (const s of subChapters) {
    const c = chMap.get(s.chapterId);
    if (c) {
      c.subChapters.push(s);
    }
  }

  // Set numbers and totals
  chapters.forEach((c, cIdx) => {
    c.chapterNum = cIdx + 1;
    let count = 0;
    c.subChapters.forEach((s, sIdx) => {
      s.subChapterNum = sIdx + 1;
      s.totalInChapter = c.subChapters.length;
      count += s.articles.length;
      s.articles.forEach((a, aIdx) => {
        a.articleNum = aIdx + 1;
        a.totalInSubChapter = s.articles.length;
      });
    });
    c.articlesCount = count;
  });

  // Wire previous and next
  // 1. Articles across whole book
  for (let idx = 0; idx < articles.length; idx++) {
    const art = articles[idx];
    if (idx > 0) {
      art.prevId = articles[idx - 1].id;
      art.prevTitle = articles[idx - 1].title;
    }
    if (idx < articles.length - 1) {
      art.nextId = articles[idx + 1].id;
      art.nextTitle = articles[idx + 1].title;
    }
  }

  // 2. Sub-chapters across book
  for (let idx = 0; idx < subChapters.length; idx++) {
    const sub = subChapters[idx];
    if (idx > 0) {
      sub.prevId = subChapters[idx - 1].id;
      sub.prevTitle = subChapters[idx - 1].title;
    }
    if (idx < subChapters.length - 1) {
      sub.nextId = subChapters[idx + 1].id;
      sub.nextTitle = subChapters[idx + 1].title;
    }
  }

  // 3. Chapters
  for (let idx = 0; idx < chapters.length; idx++) {
    const ch = chapters[idx];
    if (idx > 0) {
      ch.prevId = chapters[idx - 1].id;
      ch.prevTitle = chapters[idx - 1].title;
    }
    if (idx < chapters.length - 1) {
      ch.nextId = chapters[idx + 1].id;
      ch.nextTitle = chapters[idx + 1].title;
    }
  }

  // 4. Intro parts
  for (let idx = 0; idx < introParts.length; idx++) {
    const p = introParts[idx];
    if (idx > 0) {
      p.prevId = introParts[idx - 1].id;
      p.prevTitle = introParts[idx - 1].title;
    }
    if (idx < introParts.length - 1) {
      p.nextId = introParts[idx + 1].id;
      p.nextTitle = introParts[idx + 1].title;
    }
  }

  // Articles by ID dictionary
  const articlesById: Record<string, Article> = {};
  for (const art of articles) {
    articlesById[art.id] = art;
  }

  // Build Articles A-Z Index (ignore leading "The ")
  const azMap = new Map<string, Article[]>();
  const sortedArticles = [...articles].sort((a, b) => {
    const aClean = a.title.replace(/^the\s+/i, '').toLowerCase();
    const bClean = b.title.replace(/^the\s+/i, '').toLowerCase();
    return aClean.localeCompare(bClean);
  });

  for (const art of sortedArticles) {
    const clean = art.title.replace(/^the\s+/i, '');
    const letter = (clean.charAt(0) || 'A').toUpperCase();
    if (!azMap.has(letter)) {
      azMap.set(letter, []);
    }
    azMap.get(letter)!.push(art);
  }

  const articlesAZ: ArticlesByLetter[] = Array.from(azMap.entries())
    .map(([letter, list]) => ({ letter, articles: list }))
    .sort((a, b) => a.letter.localeCompare(b.letter));

  // Build Keywords Index
  // Every article search term, lower-cased and sorted, each followed by articles that list it
  const kwMap = new Map<string, Map<string, Article>>();
  for (const art of articles) {
    for (const term of art.terms) {
      const lower = term.toLowerCase().trim();
      if (!lower) continue;
      if (!kwMap.has(lower)) {
        kwMap.set(lower, new Map());
      }
      kwMap.get(lower)!.set(art.id, art);
    }
  }

  const keywordsIndex: KeywordItem[] = Array.from(kwMap.entries())
    .map(([term, artMap]) => ({
      term,
      articles: Array.from(artMap.values()).map((a) => ({ id: a.id, title: a.title })),
    }))
    .sort((a, b) => a.term.localeCompare(b.term));

  // Build Works Cited Index
  // Collect every list item from every article section headed "Further reading",
  // merge duplicates (same author, year and first three title words; keep the longest wording),
  // sort by author, group by first letter, show "Cited in:" with links
  const citMap = new Map<
    string,
    { text: string; author: string; firstLetter: string; artMap: Map<string, Article> }
  >();

  for (const art of articles) {
    for (const sec of art.sections) {
      if (sec.title.toLowerCase() === 'further reading') {
        for (const blk of sec.blocks) {
          if (blk.type === 'list') {
            for (const item of blk.items) {
              const { key, author, firstLetter } = normalizeCitationKey(item);
              if (!citMap.has(key)) {
                citMap.set(key, {
                  text: item,
                  author,
                  firstLetter,
                  artMap: new Map([[art.id, art]]),
                });
              } else {
                const existing = citMap.get(key)!;
                if (item.length > existing.text.length) {
                  existing.text = item;
                }
                existing.artMap.set(art.id, art);
              }
            }
          }
        }
      }
    }
  }

  const citedWorks: CitedWork[] = Array.from(citMap.values())
    .map((c) => ({
      text: c.text,
      author: c.author,
      firstLetter: c.firstLetter,
      articles: Array.from(c.artMap.values()).map((a) => ({ id: a.id, title: a.title })),
    }))
    .sort((a, b) => a.author.localeCompare(b.author));

  // Extract snippet from "intro-about-this-book"
  let aboutThisBookSnippet =
    'Reading a Site is a reference for understanding a place before changing it. It collects, in one structure, what there is to know about a site and its surroundings: the people who live in and use it, what has been built there, and the natural systems it sits in.';

  const aboutPart = introParts.find((p) => p.id === 'intro-about-this-book');
  if (aboutPart && aboutPart.blocks.length > 0 && aboutPart.blocks[0].type === 'p') {
    const text0 = aboutPart.blocks[0].text;
    const sentences = text0.match(/[^.!?]+[.!?]+/g);
    if (sentences && sentences.length >= 2) {
      aboutThisBookSnippet = sentences.slice(0, 2).join(' ').trim();
    } else {
      aboutThisBookSnippet = text0;
    }
  }

  return {
    meta,
    introParts,
    chapters,
    subChapters,
    articles,
    articlesById,
    generalReferences,
    citedWorks,
    keywordsIndex,
    articlesAZ,
    aboutThisBookSnippet,
  };
}
