import { useSyncExternalStore } from 'react';
import { readPreference, savePreference } from './lib/environment';
import translations from './locales/en.json';
import errorTranslations from './locales/errors.en.json';
export type Locale = 'zh-CN' | 'en';
let locale: Locale = readPreference('skytrace.locale') === 'en' ? 'en' : 'zh-CN';
const listeners = new Set<() => void>();
export const getLocale = () => locale;
export function setLocale(next: Locale) {
  locale = next;
  savePreference('skytrace.locale', next);
  document.documentElement.lang = next;
  document.title = next === 'en' ? 'SkyTrace · Flight atlas' : 'SkyTrace · 飞行版图';
  listeners.forEach((fn) => fn());
}
export const useLocale = () => ({
  locale: useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, getLocale),
  setLocale,
});
const dictionary: Record<string, string> = { ...translations, ...errorTranslations };
const phrases = Object.keys(dictionary)
  .filter((k) => k.length > 3 && !k.includes('{'))
  .sort((a, b) => b.length - a.length);
export function translateMessage(message: string) {
  if (locale !== 'en') return message;
  return (
    dictionary[message] ??
    phrases.reduce((text, key) => text.split(key).join(dictionary[key]), message)
  );
}
export function t(input: string | TemplateStringsArray, ...values: unknown[]): string {
  const key =
    typeof input === 'string'
      ? input
      : input.reduce((s, p, i) => s + (i ? `{${i - 1}}` : '') + p, '');
  let result = locale === 'en' ? (dictionary[key] ?? key) : key;
  if (typeof input !== 'string')
    result = result.replace(/\{(\d+)\}/g, (_, n) => String(values[Number(n)]));
  return result;
}
