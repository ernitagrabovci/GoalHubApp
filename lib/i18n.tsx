import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';

import { usePersistedState } from '@/lib/storage';
import { translations, type Lang } from '@/lib/translations';
import { sqToEn } from '@/lib/translations/phrases';

type I18nValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  /** Translates hardcoded Albanian copy to the active language. */
  tr: (text: string) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

const exactPhrases = new Map<string, string>();
const templatePhrases: { regex: RegExp; parts: string[]; hint: string }[] = [];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

for (const [from, to] of Object.entries(sqToEn)) {
  if (from.includes('{x}')) {
    const segments = from.split('{x}');
    const hint = segments
      .reduce((longest, seg) => (seg.trim().length > longest.trim().length ? seg : longest), '')
      .trim();
    templatePhrases.push({
      regex: new RegExp(`^${segments.map(escapeRegExp).join('(.*?)')}$`),
      parts: to.split('{x}'),
      hint,
    });
  } else {
    exactPhrases.set(from, to);
  }
}
templatePhrases.sort((a, b) => b.hint.length - a.hint.length);

const MONTH_TOKEN_TO_EN: Record<string, string> = {
  janar: 'January',
  shkurt: 'February',
  mars: 'March',
  prill: 'April',
  maj: 'May',
  qershor: 'June',
  korrik: 'July',
  gusht: 'August',
  shtator: 'September',
  tetor: 'October',
  nëntor: 'November',
  dhjetor: 'December',
  jan: 'Jan',
  shk: 'Feb',
  mar: 'Mar',
  pri: 'Apr',
  qer: 'Jun',
  kor: 'Jul',
  gsh: 'Aug',
  gus: 'Aug',
  sht: 'Sep',
  tet: 'Oct',
  nën: 'Nov',
  dhj: 'Dec',
};

const MONTH_TOKEN_RE = new RegExp(
  `(^|[^A-Za-zÀ-ÖØ-öø-ÿ])(${Object.keys(MONTH_TOKEN_TO_EN)
    .sort((a, b) => b.length - a.length)
    .join('|')})(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ])`,
  'gi'
);

function localizeMonthTokens(text: string): string {
  if (!/jan|shk|mar|pri|maj|qer|kor|gsh|gus|sht|tet|nën|dhj/i.test(text)) return text;
  return text.replace(MONTH_TOKEN_RE, (whole, pre: string, token: string) => {
    const en = MONTH_TOKEN_TO_EN[token.toLowerCase()];
    if (!en) return whole;
    return pre + (token === token.toUpperCase() ? en.toUpperCase() : en);
  });
}

function matchPhrase(trimmed: string): string | null {
  const direct = exactPhrases.get(trimmed);
  if (direct !== undefined) return direct;

  const collapsed = trimmed.replace(/\s+/g, ' ');
  if (collapsed !== trimmed) {
    const collapsedMatch = exactPhrases.get(collapsed);
    if (collapsedMatch !== undefined) return collapsedMatch;
  }

  for (const tpl of templatePhrases) {
    if (tpl.hint && !trimmed.includes(tpl.hint)) continue;
    const match = tpl.regex.exec(trimmed);
    if (!match) continue;
    let out = tpl.parts[0];
    for (let i = 1; i < tpl.parts.length; i++) {
      out += (match[i] ?? '') + tpl.parts[i];
    }
    return out;
  }
  return null;
}

function translateFromAlbanian(text: string): string {
  if (!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text)) return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  const mapped = matchPhrase(trimmed);
  const localized = localizeMonthTokens(mapped ?? trimmed);
  if (localized === trimmed) return text;
  const start = text.indexOf(trimmed);
  return text.slice(0, start) + localized + text.slice(start + trimmed.length);
}

/** Recursively translates string children; elements translate their own text. */
export function translateNode(
  children: ReactNode,
  tr: (text: string) => string
): ReactNode {
  if (typeof children === 'string') return tr(children);
  if (Array.isArray(children)) return children.map((child) => translateNode(child, tr));
  return children;
}

let activeLang: Lang = 'sq';

/** For non-render contexts (alerts, native prompts): translates using the active language. */
export function autoTranslate(text: string): string {
  return activeLang === 'en' ? translateFromAlbanian(text) : text;
}

/**
 * Provides the current language + t(). Albanian is the default; the chosen
 * language is persisted so it survives app restarts and can be switched
 * between Albanian and English from the settings screen.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [storedLang, setLang] = usePersistedState<Lang>('lang:code', 'sq');
  const lang: Lang = storedLang === 'en' ? 'en' : 'sq';

  useEffect(() => {
    activeLang = lang;
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (key, params) => {
        const table = translations[lang];
        const en = translations.en;
        const raw = table[key] ?? en[key] ?? key;
        if (!params) return raw;
        return raw.replace(/\{(\w+)\}/g, (_, k: string) =>
          params[k] != null ? String(params[k]) : `{${k}}`
        );
      },
      tr: (text) => (lang === 'en' ? translateFromAlbanian(text) : text),
    }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useLanguage must be used within a LanguageProvider');
  return ctx;
}
