import type { Language } from '../domain/quote';
import { LANGUAGE_NAMES } from '../i18n';
import { useI18n } from '../i18n/useI18n';

const LANGUAGES = ['tr', 'en'] as const satisfies Language[];

/** The language of the app. Every quote keeps a language of its own. */
export function LanguageToggle({ onChange }: { onChange: (language: Language) => void }) {
  const { t, language: current } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('settings.language')}
      className="flex shrink-0 rounded-full border border-field bg-white p-0.5"
    >
      {LANGUAGES.map((language) => (
        <button
          key={language}
          type="button"
          aria-pressed={language === current}
          title={t('settings.language.scope')}
          className="min-h-7 rounded-full px-2.5 text-xs font-semibold text-stone-700 hover:text-stone-950 aria-pressed:bg-brand aria-pressed:text-white"
          onClick={() => {
            if (language !== current) onChange(language);
          }}
        >
          {language.toUpperCase()}
          <span lang={language} className="sr-only">
            {' '}
            {LANGUAGE_NAMES[language]}
          </span>
        </button>
      ))}
    </div>
  );
}
