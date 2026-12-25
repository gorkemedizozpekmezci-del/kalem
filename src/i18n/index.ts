import type { Language } from '../domain/quote';
import { en } from './en';
import { createFormat, fillMessage, type Format, type MessageParams } from './format';
import { tr } from './tr';

export type MessageKey = keyof typeof tr;
/** Every language must define every key, so a missing translation fails the type check. */
export type Messages = Record<MessageKey, string>;

export const catalogs: Record<Language, Messages> = { tr, en };

/** Each language under its own name, so that everyone can find theirs. */
export const LANGUAGE_NAMES: Record<Language, string> = { tr: 'Türkçe', en: 'English' };

export interface I18n extends Format {
  language: Language;
  /** Looks up a message and fills in its `{placeholders}`. */
  t: (key: MessageKey, params?: MessageParams) => string;
}

export function createI18n(language: Language): I18n {
  return {
    ...createFormat(language),
    language,
    t: (key, params) => fillMessage(catalogs[language][key], params),
  };
}

export function detectLanguage(preferred: readonly string[]): Language {
  return preferred[0]?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}
