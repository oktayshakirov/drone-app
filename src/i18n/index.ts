/**
 * The app's texts and its current language.
 *
 * This file imports nothing from React Native, so the tests and the plain helper functions can use
 * it. Components call `useT()` (see useT.ts) so they redraw when the language changes; everything
 * else calls `t()`, which always answers in the current language.
 */
import { bg } from "./texts/bg";
import { de } from "./texts/de";
import { en, type TextKey, type Texts } from "./texts/en";
import { es } from "./texts/es";
import { fr } from "./texts/fr";
import { it } from "./texts/it";
import { pl } from "./texts/pl";
import { ptBR } from "./texts/pt-BR";
import { tr } from "./texts/tr";

export type { TextKey, Texts };

/** Every language of the app, under its own name, in the order of the settings list. */
export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "de", label: "Deutsch" },
  { id: "es", label: "Español" },
  { id: "fr", label: "Français" },
  { id: "it", label: "Italiano" },
  { id: "pl", label: "Polski" },
  { id: "pt-BR", label: "Português (Brasil)" },
  { id: "tr", label: "Türkçe" },
  { id: "bg", label: "Български" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["id"];
/** What the user picked: a language, or "auto" to follow the phone. */
export type LanguageSetting = "auto" | LanguageCode;

export const TEXTS: Record<LanguageCode, Texts> = {
  en,
  de,
  es,
  fr,
  it,
  pl,
  "pt-BR": ptBR,
  tr,
  bg,
};

export type TextParams = Record<string, string | number>;
export type Translate = (key: TextKey, params?: TextParams) => string;

function makeTranslate(texts: Texts): Translate {
  return (key, params) => {
    const text = texts[key] ?? en[key] ?? key;
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
      name in params ? String(params[name]) : whole,
    );
  };
}

/** One fixed function per language, so it works as a dependency in useMemo and useEffect. */
const TRANSLATE = Object.fromEntries(
  LANGUAGES.map(({ id }) => [id, makeTranslate(TEXTS[id])]),
) as Record<LanguageCode, Translate>;

let current: LanguageCode = "en";
const listeners = new Set<() => void>();

export function getLanguage(): LanguageCode {
  return current;
}

export function setLanguage(language: LanguageCode): void {
  if (language === current) return;
  current = language;
  listeners.forEach((listener) => listener());
}

export function subscribeToLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The translate function of the current language. */
export function getTranslate(): Translate {
  return TRANSLATE[current];
}

/** Translate into the current language. Components use `useT()` instead. */
export const t: Translate = (key, params) => TRANSLATE[current](key, params);

export function isLanguageCode(value: unknown): value is LanguageCode {
  return LANGUAGES.some(({ id }) => id === value);
}

/**
 * First of the phone's languages that the app speaks, e.g. ["nl-NL", "de-DE"] gives German.
 * Portuguese from any country gets the Brazilian text. English when nothing fits.
 */
export function pickLanguage(phoneLanguages: readonly string[]): LanguageCode {
  for (const tag of phoneLanguages) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    const match = LANGUAGES.find(({ id }) => id.toLowerCase().split("-")[0] === base);
    if (match) return match.id;
  }
  return "en";
}

/**
 * Capitals for the small grey labels, which are styled "uppercase". The phone turns the Turkish "i"
 * into "I" there, but the right letter is "İ", so Turkish is done here.
 */
export function caps(text: string): string {
  return current === "tr" ? text.replace(/i/g, "İ").toUpperCase() : text;
}

/** A number with one decimal, written with the point or comma of the language. */
export function oneDecimal(value: number): string {
  return value.toFixed(1).replace(".", t("units.decimal"));
}
