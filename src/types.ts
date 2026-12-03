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
  prevId?: string;
  prevTitle?: string;
  nextId?: string;
  nextTitle?: string;
}

export interface Article {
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
  articleNum: number;
  totalInSubChapter: number;
  bookArticleIndex: number;
  prevId?: string;
  prevTitle?: string;
  nextId?: string;
  nextTitle?: string;
  rawMarkdown: string;
  searchTitle: string;
  searchTerms: string[];
  searchLeadAndQuestion: string;
  searchBody: string;
}

export interface SubChapter {
  id: string;
  slug: string;
  title: string;
  chapterId: string;
  chapterTitle: string;
  question: string;
  keywords: string[];
  sections: Section[];
  articles: Article[];
  subChapterNum: number;
  totalInChapter: number;
  prevId?: string;
  prevTitle?: string;
  nextId?: string;
  nextTitle?: string;
}

export interface Chapter {
  id: string;
  slug: string;
  title: string;
  strap: string;
  keywords: string[];
  sections: Section[];
  subChapters: SubChapter[];
  chapterNum: number;
  articlesCount: number;
  prevId?: string;
  prevTitle?: string;
  nextId?: string;
  nextTitle?: string;
}

export interface CitedWork {
  text: string;
  author: string;
  firstLetter: string;
  articles: { id: string; title: string }[];
}

export interface KeywordItem {
  term: string;
  articles: { id: string; title: string }[];
}

export interface ArticlesByLetter {
  letter: string;
  articles: Article[];
}

export interface BookData {
  meta: Frontmatter;
  introParts: IntroPart[];
  chapters: Chapter[];
  subChapters: SubChapter[];
  articles: Article[];
  articlesById: Record<string, Article>;
  generalReferences: string[];
  citedWorks: CitedWork[];
  keywordsIndex: KeywordItem[];
  articlesAZ: ArticlesByLetter[];
  aboutThisBookSnippet: string;
}
