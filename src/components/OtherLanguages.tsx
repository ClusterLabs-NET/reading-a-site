import i18n from '../i18n/titles.json';
import { toPath } from '../routes';
import { trackLanguageSwitch } from '../utils/analytics';

type Lang = 'ar' | 'zh' | 'de' | 'fr' | 'es' | 'ru' | 'it' | 'el' | 'hi' | 'ja';
const LANGS = i18n.langs as Lang[];
const NAMES = i18n.langNames as Record<string, string>;
const TITLES = i18n.titles as Record<string, string[]>;

/** Pages that exist in all six other languages (see scripts/translated-pages.ts). */
const TRANSLATED = /^(home|intro-|c-|s-|index-)/;

/**
 * The page title in the six other languages of the site's audience.
 * Where the page has been translated, each title links to that version.
 */
export default function OtherLanguages({ title, pageId }: { title: string; pageId?: string }) {
  const tr = TITLES[title];
  if (!tr) return null;
  const linked = !!pageId && TRANSLATED.test(pageId);
  return (
    <aside className="other-langs" aria-label="This page in other languages">
      <span className="other-langs-label">In other languages</span>
      <ul>
        {LANGS.map((lang, i) => (
          <li key={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            <span className="other-langs-name">{NAMES[lang]}</span>{' '}
            {linked ? <a
                href={`/${lang}${toPath(pageId!)}`}
                hrefLang={lang}
                onClick={() =>
                  trackLanguageSwitch({ source: 'other_languages', toLanguage: lang, pageId: pageId!, translatedPage: true })
                }
              >
                {tr[i]}
              </a> : <span>{tr[i]}</span>}
          </li>
        ))}
      </ul>
    </aside>
  );
}
