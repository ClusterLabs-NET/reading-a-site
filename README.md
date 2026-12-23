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

## Analytics

Google Analytics 4 is loaded only when `VITE_GA_MEASUREMENT_ID` is set at build time. Events are defined in [`src/utils/analytics.ts`](src/utils/analytics.ts).

| Event | When | Main parameters |
| --- | --- | --- |
| `visit_start` | First page of a visit (a visit ends after 30 min idle) | `visitor_type`, `visit_number`, `days_since_last_visit`, `days_since_first_visit` |
| `article_view` | An article is opened | `article_title`, `chapter`, `subchapter`, `view_number`, `is_repeat_view`, `visit_number` |
| `article_scroll` | Reader passes 25 / 50 / 75 / 100 % of the article | `article_title`, `percent_scrolled` |
| `article_section_view` | A section heading comes into view (once per view) | `article_title`, `section_title`, `section_index`, `sections_total` |
| `article_read_complete` | 90 % depth and at least 20 s of active reading | `article_title`, `engagement_time_sec` |
| `article_reading_time` | Reader leaves the article (link, back, tab close) | `engagement_time_sec` (active time only), `duration_bucket`, `max_scroll_percent`, `sections_seen`, `read_complete` |
| `search`, `search_no_results` | Search typed or submitted | `search_term`, `results_count` |
| `language_switch` | Language menu or "In other languages" link | `to_language`, `page_id`, `switch_source` |
| `navigation_click`, `pager_click`, `toc_jump` | Any menu, breadcrumb, card, pager or contents link | `nav_source`, `target_type`, `target_title` |
| `click_button` | Copy / download Markdown, keyword chips, modal, outbound | `button_name`, `article_title` |
| `section_toggle` | Menu sections opened or closed | `section_level`, `section_title`, `toggle_action` |
| `view_chapter`, `view_subchapter`, `view_intro_part`, `view_index_page` | Those pages are opened | titles and ids |

Active reading time counts only while the tab is visible and the reader has scrolled, moved, typed or touched in the last 60 seconds.

User properties: `visitor_type`, `visit_count_bucket`.

Parameters appear in GA4 reports only after they are registered under **Admin → Custom definitions**. Register as event-scoped dimensions: `article_title`, `chapter`, `subchapter`, `section_title`, `is_repeat_view`, `duration_bucket`, `read_complete`, `percent_scrolled`, `search_term`, `to_language`, `nav_source`, `button_name`, `visitor_type`; as custom metrics: `engagement_time_sec` (seconds), `max_scroll_percent`, `sections_seen`, `view_number`, `visit_number`, `days_since_last_visit`; as user-scoped dimensions: `visitor_type`, `visit_count_bucket`.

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
