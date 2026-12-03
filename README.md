# Reading a Site

**A guidebook for understanding spatial contexts.** Compiled and edited by Zeid Yazid Fuad Al Madi | [Cluster Labs](https://clusterlabs.net)

Live site: **https://readingasite.clusterlabs.net**

Reading a Site is a wiki-style reference for site analysis across three overlapping systems (human, built and natural): 3 chapters, 21 sub-chapters and 205 articles. Each article covers what the subject is, the six questions, what to look at and map, how to read it, quantities and indicators, scales, kinds of data source, patterns and pitfalls, and further reading.

## How it works

The whole book lives in one file, [`public/content.md`](public/content.md). Everything else is generated from it.

`npm run build` does two things:

1. **Vite** builds the React reader (`src/`).
2. **`scripts/build-static.ts`** turns the build into a complete static site:
   - one pre-rendered HTML page per introduction part, chapter, sub-chapter and article, each with its own title, description and canonical URL, so pages can be found by search engines and previewed when shared;
   - the read-only **API** as static JSON and Markdown files under `/api/`;
   - `sitemap.xml`, `robots.txt` and `llms.txt`;
   - a check that the reader and the API parse `content.md` identically (the build fails if they drift apart).

Pushing to `main` builds and deploys to GitHub Pages through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

## URLs

| Page | Path |
| --- | --- |
| Introduction part | `/introduction/<slug>/` |
| Chapter | `/chapters/<slug>/` |
| Sub-chapter | `/subchapters/<chapter-slug>-<slug>/` |
| Article | `/articles/<slug>/` |
| Indexes | `/index/articles/`, `/index/keywords/`, `/index/resources/` |
| Search | `/search/?q=<terms>` |

Old links of the form `/#a-<slug>` are redirected to the new paths.

## API

No key, no rate limit, cross-origin allowed, `GET` only. Guide: [`/api/`](https://readingasite.clusterlabs.net/api/).

| Endpoint | Returns |
| --- | --- |
| `/api/search-index.json` | Every article's title, question, lead and terms, for searching on your side |
| `/api/articles/<id>.json` | One article with full diagnostics |
| `/api/articles/<id>.md` | One article as Markdown |
| `/api/framework.json` | The full taxonomy |
| `/api/database.json` | Everything in one file |
| `/api/llm-instructions.md` | Methodology and system prompt for LLM agents |
| `/api/openapi.json` | OpenAPI 3.1 description |

## Develop

```bash
npm install
npm run dev       # reader at http://localhost:5173
npm run build     # full static site in dist/
npm run preview   # serve dist/
```

Optional build settings (repository variables on GitHub, or a local `.env`): `SITE_URL`, `VITE_GA_MEASUREMENT_ID`.

## Rights

© Cluster Labs. All rights reserved unless a licence file in this repository says otherwise.
