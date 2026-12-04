import i18n from '../i18n/titles.json';

type Lang = 'ar' | 'zh' | 'de' | 'fr' | 'es' | 'ru';
const LANGS = i18n.langs as Lang[];
const NAMES = i18n.langNames as Record<string, string>;
const TITLES = i18n.titles as Record<string, string[]>;

/**
 * The page title in the six other languages of the site's audience.
 * Real, readable text (not hidden), so readers and search engines in those
 * languages can find and recognise the page.
 */
export default function OtherLanguages({ title }: { title: string }) {
  const tr = TITLES[title];
  if (!tr) return null;
  return (
    <aside className="other-langs" aria-label="This title in other languages">
      <span className="other-langs-label">In other languages</span>
      <ul>
        {LANGS.map((lang, i) => (
          <li key={lang} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            <span className="other-langs-name">{NAMES[lang]}</span> <span>{tr[i]}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
