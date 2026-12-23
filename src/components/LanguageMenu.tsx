import i18n from '../i18n/titles.json';
import { pathToId, toPath } from '../routes';
import { trackLanguageSwitch } from '../utils/analytics';

const LANGS = ['en', ...(i18n.langs as string[])];
const NAMES = i18n.langNames as Record<string, string>;
/** Pages that exist in every language (see scripts/translated-pages.ts). */
const TRANSLATED = /^(home|intro-|c-|s-|index-)/;

/**
 * Language menu in the top bar. Goes to the same page in the chosen language
 * when it has been translated, otherwise to that language's home page.
 */
export default function LanguageMenu() {
  return (
    <select
      className="langsel"
      aria-label="Language"
      value="en"
      onChange={(e) => {
        const lang = e.target.value;
        if (lang === 'en') return;
        const id = pathToId(window.location.pathname);
        const translated = TRANSLATED.test(id);
        trackLanguageSwitch({ source: 'language_menu', toLanguage: lang, pageId: id, translatedPage: translated });
        window.location.href = translated ? `/${lang}${toPath(id)}` : `/${lang}/`;
      }}
    >
      {LANGS.map((l) => (
        <option key={l} value={l} lang={l}>
          {NAMES[l]}
        </option>
      ))}
    </select>
  );
}
