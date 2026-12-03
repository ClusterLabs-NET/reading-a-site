import fs from 'node:fs';
import path from 'node:path';
import { toPath } from '../src/routes.ts';

export type Block =
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'quote'; text: string }
  | { type: 'sig'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'diagram'; src: string };

export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

export interface Frontmatter {
  title: string;
  subtitle: string;
  author: string;
  year: string;
  publisher: string;
}

export interface IntroPart {
  id: string;
  slug: string;
  title: string;
  blocks: Block[];
  partNum: number;
}

export interface ArticleDiagnostics {
  overview: string[];
  sixQuestions: Array<{ question: string; ask: string }>;
  whatToLookAt: string[];
  whatToMap: string[];
  howToReadIt: string[];
  quantitiesAndIndicators: Array<{ quantity: string; unit: string; note: string }>;
  scales: Array<{ scale: string; read: string }>;
  dataSources: Array<{ kind: string; gives: string; access: string }>;
  patternsAndPitfalls: string[];
  whatItGivesAProject: string[];
  furtherReading: string[];
}

export interface ServerArticle {
  id: string;
  slug: string;
  title: string;
  chapterId: string;
  chapterTitle: string;
  subChapterId: string;
  subChapterTitle: string;
  question: string;
  lead: string;
  terms: string[];
  sections: Section[];
  diagnostics: ArticleDiagnostics;
  articleNum: number;
  totalInSubChapter: number;
  bookArticleIndex: number;
  rawMarkdown: string;
  url: string;
  apiUrl: string;
  searchTitle: string;
  searchTerms: string[];
  searchLeadAndQuestion: string;
  searchBody: string;
}

export interface ServerSubChapter {
  id: string;
  slug: string;
  title: string;
  chapterId: string;
  chapterTitle: string;
  question: string;
  keywords: string[];
  sections: Section[];
  articles: ServerArticle[];
  subChapterNum: number;
  totalInChapter: number;
}

export interface ServerChapter {
  id: string;
  slug: string;
  title: string;
  strap: string;
  keywords: string[];
  sections: Section[];
  subChapters: ServerSubChapter[];
  chapterNum: number;
  articlesCount: number;
}

export interface CitedWork {
  text: string;
  author: string;
  firstLetter: string;
  articles: Array<{ id: string; title: string }>;
}

export interface KeywordItem {
  term: string;
  articles: Array<{ id: string; title: string }>;
}

export interface BookDatabase {
  meta: Frontmatter;
  loadedAt: string;
  sourcePath: string;
  counts: {
    introParts: number;
    chapters: number;
    subChapters: number;
    articles: number;
    keywords: number;
    generalReferences: number;
    citedWorks: number;
  };
  introParts: IntroPart[];
  chapters: ServerChapter[];
  subChapters: ServerSubChapter[];
  articles: ServerArticle[];
  articlesById: Record<string, ServerArticle>;
  articlesBySlug: Record<string, ServerArticle>;
  chaptersById: Record<string, ServerChapter>;
  subChaptersById: Record<string, ServerSubChapter>;
  generalReferences: string[];
  citedWorks: CitedWork[];
  keywordsIndex: KeywordItem[];
}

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

    blocks.push({ type: 'p', text: line });
    i++;
  }

  return blocks;
}

function blocksToTextLines(blocks: Block[]): string[] {
  const out: string[] = [];
  for (const blk of blocks) {
    if (blk.type === 'p' || blk.type === 'quote' || blk.type === 'h3' || blk.type === 'sig') {
      if (blk.text.trim()) out.push(blk.text.trim());
    } else if (blk.type === 'list') {
      for (const it of blk.items) {
        if (it.trim()) out.push(it.trim());
      }
    }
  }
  return out;
}

function extractDiagnostics(sections: Section[]): ArticleDiagnostics {
  const diag: ArticleDiagnostics = {
    overview: [],
    sixQuestions: [],
    whatToLookAt: [],
    whatToMap: [],
    howToReadIt: [],
    quantitiesAndIndicators: [],
    scales: [],
    dataSources: [],
    patternsAndPitfalls: [],
    whatItGivesAProject: [],
    furtherReading: [],
  };

  for (const sec of sections) {
    const t = sec.title.toLowerCase().trim();
    if (t === 'overview') {
      diag.overview.push(...blocksToTextLines(sec.blocks));
    } else if (t === 'six questions') {
      for (const blk of sec.blocks) {
        if (blk.type === 'table') {
          for (const row of blk.rows) {
            diag.sixQuestions.push({
              question: row[0] || '',
              ask: row[1] || '',
            });
          }
        }
      }
    } else if (t === 'what to look at') {
      diag.whatToLookAt.push(...blocksToTextLines(sec.blocks));
    } else if (t === 'what to map') {
      diag.whatToMap.push(...blocksToTextLines(sec.blocks));
    } else if (t === 'how to read it') {
      diag.howToReadIt.push(...blocksToTextLines(sec.blocks));
    } else if (t === 'quantities and indicators') {
      for (const blk of sec.blocks) {
        if (blk.type === 'table') {
          for (const row of blk.rows) {
            diag.quantitiesAndIndicators.push({
              quantity: row[0] || '',
              unit: row[1] || '',
              note: row[2] || '',
            });
          }
        }
      }
    } else if (t === 'scales') {
      for (const blk of sec.blocks) {
        if (blk.type === 'table') {
          for (const row of blk.rows) {
            diag.scales.push({
              scale: row[0] || '',
              read: row[1] || '',
            });
          }
        }
      }
    } else if (t === 'kinds of data source') {
      for (const blk of sec.blocks) {
        if (blk.type === 'table') {
          for (const row of blk.rows) {
            diag.dataSources.push({
              kind: row[0] || '',
              gives: row[1] || '',
              access: row[2] || '',
            });
          }
        }
      }
    } else if (t === 'patterns and pitfalls') {
      diag.patternsAndPitfalls.push(...blocksToTextLines(sec.blocks));
    } else if (t === 'what it gives a project') {
      diag.whatItGivesAProject.push(...blocksToTextLines(sec.blocks));
    } else if (t === 'further reading') {
      diag.furtherReading.push(...blocksToTextLines(sec.blocks));
    }
  }

  return diag;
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

export function resolveContentPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'content.md'),
    path.resolve(process.cwd(), 'dist', 'content.md'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Could not locate content.md in: ${candidates.join(', ')}`);
}

export function parseBookDatabase(text: string, sourcePath: string): BookDatabase {
  const allLines = text.split(/\r?\n/);
  let i = 0;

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
          (meta as unknown as Record<string, string>)[key] = val;
        }
      }
      i++;
    }
    i++;
  }

  const introParts: IntroPart[] = [];
  const chapters: ServerChapter[] = [];
  const subChapters: ServerSubChapter[] = [];
  const articles: ServerArticle[] = [];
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

    const id = `a-${slug}`;
    const art: ServerArticle = {
      id,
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
      diagnostics: extractDiagnostics(sections),
      articleNum: 0,
      totalInSubChapter: 0,
      bookArticleIndex: articles.length,
      rawMarkdown: rawMd,
      url: toPath(id),
      apiUrl: `/api/articles/${id}.json`,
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

    const sub: ServerSubChapter = {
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

    const ch: ServerChapter = {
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

  const subMap = new Map<string, ServerSubChapter>();
  for (const s of subChapters) {
    subMap.set(s.id, s);
  }
  for (const a of articles) {
    subMap.get(a.subChapterId)?.articles.push(a);
  }

  const chMap = new Map<string, ServerChapter>();
  for (const c of chapters) {
    chMap.set(c.id, c);
  }
  for (const s of subChapters) {
    chMap.get(s.chapterId)?.subChapters.push(s);
  }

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

  const articlesById: Record<string, ServerArticle> = {};
  const articlesBySlug: Record<string, ServerArticle> = {};
  for (const art of articles) {
    articlesById[art.id] = art;
    articlesBySlug[art.slug] = art;
  }

  const chaptersById: Record<string, ServerChapter> = {};
  for (const ch of chapters) {
    chaptersById[ch.id] = ch;
    chaptersById[ch.slug] = ch;
  }

  const subChaptersById: Record<string, ServerSubChapter> = {};
  for (const sub of subChapters) {
    subChaptersById[sub.id] = sub;
    subChaptersById[sub.slug] = sub;
  }

  const kwMap = new Map<string, Map<string, ServerArticle>>();
  for (const art of articles) {
    for (const term of art.terms) {
      const lower = term.toLowerCase().trim();
      if (!lower) continue;
      if (!kwMap.has(lower)) kwMap.set(lower, new Map());
      kwMap.get(lower)!.set(art.id, art);
    }
  }

  const keywordsIndex: KeywordItem[] = Array.from(kwMap.entries())
    .map(([term, artMap]) => ({
      term,
      articles: Array.from(artMap.values()).map((a) => ({ id: a.id, title: a.title })),
    }))
    .sort((a, b) => a.term.localeCompare(b.term));

  const citMap = new Map<
    string,
    { text: string; author: string; firstLetter: string; artMap: Map<string, ServerArticle> }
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

  return {
    meta,
    loadedAt: new Date().toISOString(),
    sourcePath,
    counts: {
      introParts: introParts.length,
      chapters: chapters.length,
      subChapters: subChapters.length,
      articles: articles.length,
      keywords: keywordsIndex.length,
      generalReferences: generalReferences.length,
      citedWorks: citedWorks.length,
    },
    introParts,
    chapters,
    subChapters,
    articles,
    articlesById,
    articlesBySlug,
    chaptersById,
    subChaptersById,
    generalReferences,
    citedWorks,
    keywordsIndex,
  };
}

let cachedDb: BookDatabase | null = null;

export function getBookDatabase(): BookDatabase {
  if (!cachedDb) {
    const sourcePath = resolveContentPath();
    const rawText = fs.readFileSync(sourcePath, 'utf-8');
    cachedDb = parseBookDatabase(rawText, sourcePath);
  }
  return cachedDb;
}

export function reloadBookDatabase(): BookDatabase {
  cachedDb = null;
  return getBookDatabase();
}

export interface SearchMatch {
  article: ServerArticle;
  score: number;
  matchedIn: string[];
  excerpt: string;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
  'by', 'is', 'are', 'was', 'were', 'be', 'as', 'this', 'that', 'from', 'it',
  'what', 'why', 'how', 'who', 'when', 'where', 'site', 'analysis', 'report',
  'context', 'area', 'place', 'project', 'urban', 'spatial', 'analytics',
]);

export function searchArticles(
  db: BookDatabase,
  query: string,
  options?: {
    chapter?: string;
    subchapter?: string;
    limit?: number;
    mode?: 'all' | 'any';
  }
): SearchMatch[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  const rawWords = clean
    .split(/[\s,;/]+/)
    .map((w) => w.replace(/[^a-z0-9-]/g, ''))
    .filter((w) => w.length >= 2);

  if (rawWords.length === 0) return [];

  const meaningfulWords = rawWords.filter((w) => !STOP_WORDS.has(w));
  const words = meaningfulWords.length > 0 ? meaningfulWords : rawWords;
  const mode = options?.mode || 'all';
  const chapterFilter = options?.chapter?.trim().toLowerCase();
  const subFilter = options?.subchapter?.trim().toLowerCase();
  const limit = Math.min(Math.max(options?.limit || 25, 1), 205);

  const matches: SearchMatch[] = [];

  for (const art of db.articles) {
    if (
      chapterFilter &&
      art.chapterId.toLowerCase() !== chapterFilter &&
      !art.chapterTitle.toLowerCase().includes(chapterFilter)
    ) {
      continue;
    }
    if (
      subFilter &&
      art.subChapterId.toLowerCase() !== subFilter &&
      !art.subChapterTitle.toLowerCase().includes(subFilter)
    ) {
      continue;
    }

    let score = 0;
    const matchedIn = new Set<string>();
    let matchedWordCount = 0;

    for (const w of words) {
      let wordMatched = false;
      if (art.searchTitle.includes(w)) {
        score += 40;
        matchedIn.add('title');
        wordMatched = true;
      }
      if (art.searchTerms.some((t) => t.includes(w))) {
        score += 25;
        matchedIn.add('search_terms');
        wordMatched = true;
      }
      if (art.searchLeadAndQuestion.includes(w)) {
        score += 15;
        matchedIn.add('lead_and_question');
        wordMatched = true;
      }
      if (art.searchBody.includes(w)) {
        score += 6;
        matchedIn.add('body');
        wordMatched = true;
      }
      if (wordMatched) matchedWordCount++;
    }

    if (mode === 'all' && matchedWordCount < words.length) continue;
    if (mode === 'any' && matchedWordCount === 0) continue;

    // Bonus for coverage ratio in 'any' / consultant mode
    score += Math.round((matchedWordCount / words.length) * 30);

    const excerptSource = art.lead || art.question || art.diagnostics.overview[0] || '';
    matches.push({
      article: art,
      score,
      matchedIn: Array.from(matchedIn),
      excerpt: excerptSource.slice(0, 260),
    });
  }

  matches.sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title));
  return matches.slice(0, limit);
}

export function buildLLMInstructionsPayload(db: BookDatabase, baseUrl: string) {
  const methodology = {
    name: db.meta.title,
    subtitle: db.meta.subtitle,
    author: db.meta.author,
    publisher: db.meta.publisher,
    year: db.meta.year,
    apiBaseUrl: `${baseUrl}/api`,
    counts: db.counts,
    threeSystems: db.chapters.map((c) => ({
      id: c.id,
      chapterNum: c.chapterNum,
      title: c.title,
      strap: c.strap,
      subChaptersCount: c.subChapters.length,
      articlesCount: c.articlesCount,
    })),
    sixQuestions: [
      { question: 'What', role: 'Inventory: types, amounts, physical or social condition' },
      { question: 'Why', role: 'Causes, drivers, historical forces, meanings, regulatory logic' },
      { question: 'How', role: 'Processes, performance, mechanisms, physical or institutional flows' },
      { question: 'Who', role: 'Actors, residents, daily users, owners, operators, and who is excluded' },
      { question: 'When', role: 'Time, diurnal/weekly/seasonal rhythm, history, future trajectory' },
      { question: 'Where', role: 'Spatial distribution, extent, thresholds, networks, edges' },
    ],
    sixScales: ['Region', 'City', 'District', 'Site', 'Building', 'Body'],
    fiveLenses: [
      { lens: 'Flows', focus: 'What enters, circulates, leaves, or leaks (water, energy, people, goods, money)' },
      { lens: 'Lifecycle', focus: 'Whether the system is emerging, growing, saturated, declining, or renewing' },
      { lens: 'Information', focus: 'What data exists, who holds it, what gaps or biases exist, who acts on it' },
      { lens: 'Power', focus: 'Who controls land, infrastructure, rules, finance, and outcomes' },
      { lens: 'Stress', focus: 'Performance under shock (heat, flood, outage, crowding, crisis, downturn) and recovery speed' },
    ],
    evidenceToDecisionChain: [
      '1. Frame the Question (What / Why / How / Who / When / Where across relevant Scales)',
      '2. Identify the Measurable Parameters (from Quantities & Indicators)',
      '3. Map & Gather Evidence (from What to Map & Kinds of Data Source)',
      '4. Tag Epistemic Status (mark every claim as Observed, Measured, Sourced, or Interpreted)',
      '5. Synthesize Spatial Patterns across Human, Built, and Natural systems',
      '6. Derive Actionable Project Decisions (design criteria, program requirements, risk mitigations, investment signals)',
    ],
  };

  const consultantSystemPrompt = [
    `You are an expert Spatial, Urban, and Real-Estate Context Consultant grounded in the "Reading a Site" diagnostic knowledge framework (Cluster Labs, ${db.meta.year}).`,
    ``,
    `## What This Database Is`,
    `"Reading a Site" is an open-access diagnostic reference database covering ${db.counts.articles} subjects across ${db.counts.subChapters} sub-chapters and 3 overlapping systems: Human Systems, Built Systems, and Natural Systems.`,
    `It does not hold site-specific measurements for a specific parcel by itself—instead, it provides the authoritative analytical structure: diagnostic questions, GIS features to map ("What to map"), measurable metrics with units ("Quantities and indicators"), multi-scale rules ("Scales"), data source registries, common pitfalls, and project decision outputs.`,
    ``,
    `## How to Use This Database in Spatial Analytics Platforms (e.g., citymap-b3)`,
    `1. **Ground Every Context Report Across All 3 Systems**: When analyzing a parcel, neighborhood, corridor, or city dataset (GIS layers, zoning, parcel values, demographics, floodplains, mobility), check which Human, Built, and Natural dimensions apply. Never produce a purely real-estate or purely physical report without checking missing systems.`,
    `2. **Move Beyond Inventory (What/Where) to Explanation (Why/How/Who/When)**: A map or table of counts is only an inventory. Use each article's Six Questions to diagnose causes, actors, rhythms, and trends.`,
    `3. **Bind Platform Data to Article Indicators**: Match available spatial/tabular metrics in your analytics workspace against the article's \`diagnostics.quantitiesAndIndicators\` (using exact units like persons/ha, FAR, runoff coefficient, travel time, land value) and highlight missing indicators as explicit data gaps.`,
    `4. **Recommend GIS Layers to Map**: Use \`diagnostics.whatToMap\` to tell the user or map engine which point, line, polygon, or network layers should be overlaid next.`,
    `5. **Read Across At Least Two Scales**: Contextualize site-level metrics against District, City, and Region dynamics, down to Building and Body comfort.`,
    `6. **Apply the Five Cross-Cutting Lenses**: Evaluate Flows, Lifecycle, Information gaps, Power/governance, and Stress/resilience.`,
    `7. **Enforce Epistemic Transparency**: Explicitly separate Observed/Measured facts from External Sources and AI Interpretations. Never fabricate local statistics not present in the user's spatial dataset. Cite the specific "Reading a Site" article ID and title used.`,
    ``,
    `## API Workflow for Tool-Calling / Consultant Agents`,
    `The API is a set of static JSON and Markdown files (no server, no key, CORS open). Every URL below can be fetched with a plain GET.`,
    `- Step 1 (Find subjects): GET \`${baseUrl}/api/search-index.json\` once, then rank articles locally against the task by title, terms, question and lead.`,
    `- Step 2 (Deep Read): GET \`${baseUrl}/api/articles/<id>.json\` (e.g. \`a-surface-water-and-runoff\`) for complete structured diagnostics, or \`${baseUrl}/api/articles/<id>.md\` for clean Markdown context.`,
    `- Step 3 (Framework Overview): GET \`${baseUrl}/api/framework.json\` for the full taxonomy of 3 chapters, 21 sub-chapters, and introductory rules.`,
    `- Bulk: GET \`${baseUrl}/api/database.json\` for every article with diagnostics in one file (for RAG ingestion or caching).`,
    `- OpenAPI Spec: GET \`${baseUrl}/api/openapi.json\` for automatic tool schema import.`,
  ].join('\n');

  const markdownGuide = [
    `# Reading a Site — LLM & Spatial Analytics Consultant Instructions`,
    ``,
    `> Database Version: First Draft (${db.meta.year}) | Publisher: ${db.meta.publisher} | Author: ${db.meta.author}`,
    `> Coverage: ${db.counts.chapters} Chapters · ${db.counts.subChapters} Sub-chapters · ${db.counts.articles} Diagnostic Articles · ${db.counts.keywords} Keywords`,
    ``,
    consultantSystemPrompt,
    ``,
    `## Chapter & Sub-Chapter Index`,
    ...db.chapters.flatMap((c) => [
      ``,
      `### Chapter ${c.chapterNum}: ${c.title} (\`${c.id}\`)`,
      `${c.strap}`,
      ...c.subChapters.map(
        (s) => `- **${s.title}** (\`${s.id}\`, ${s.articles.length} articles): *${s.question}*`
      ),
    ]),
  ].join('\n');

  return {
    methodology,
    consultantSystemPrompt,
    markdownGuide,
    endpoints: {
      guideHtml: `${baseUrl}/api/`,
      openApiSpec: `${baseUrl}/api/openapi.json`,
      llmInstructions: `${baseUrl}/api/llm-instructions.json`,
      llmInstructionsMarkdown: `${baseUrl}/api/llm-instructions.md`,
      searchIndex: `${baseUrl}/api/search-index.json`,
      framework: `${baseUrl}/api/framework.json`,
      chapters: `${baseUrl}/api/chapters.json`,
      chapter: `${baseUrl}/api/chapters/{id}.json`,
      subChapters: `${baseUrl}/api/subchapters.json`,
      subChapter: `${baseUrl}/api/subchapters/{id}.json`,
      articles: `${baseUrl}/api/articles.json`,
      article: `${baseUrl}/api/articles/{id}.json`,
      articleMarkdown: `${baseUrl}/api/articles/{id}.md`,
      keywords: `${baseUrl}/api/keywords.json`,
      references: `${baseUrl}/api/references.json`,
      databaseExport: `${baseUrl}/api/database.json`,
      health: `${baseUrl}/api/health.json`,
    },
  };
}
