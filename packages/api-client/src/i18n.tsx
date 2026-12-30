'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { formatMoney, type Lang } from '@tabliya/contracts';
import { store } from './http';
import { DICT, type Key } from './dict';

interface Ctx {
  lang: Lang; dir: 'rtl' | 'ltr'; toggle: () => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  money: (piasters: number) => string;
  name: (o: { nameAr: string; nameEn: string }) => string;
  desc: (o: { descAr: string; descEn: string }) => string;
  time: (iso: string) => string;
  date: (iso: string) => string;
}

const LangContext = createContext<Ctx | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('ar');
  useEffect(() => setLang(store.get<Lang>('lang', 'ar')), []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const value = useMemo<Ctx>(() => {
    const ar = lang === 'ar';
    const locale = ar ? 'ar-EG-u-nu-latn' : 'en-GB';
    return {
      lang, dir: ar ? 'rtl' : 'ltr',
      toggle: () => { const next = ar ? 'en' : 'ar'; store.set('lang', next); setLang(next); },
      t: (key, vars) => {
        let s: string = DICT[key][ar ? 0 : 1];
        for (const [k, v] of Object.entries(vars ?? {})) s = s.replace(`{${k}}`, String(v));
        return s;
      },
      money: (n) => formatMoney(n, lang),
      name: (o) => (ar ? o.nameAr : o.nameEn),
      desc: (o) => (ar ? o.descAr : o.descEn),
      time: (iso) => new Date(iso).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }),
      date: (iso) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
    };
  }, [lang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): Ctx {
  const c = useContext(LangContext);
  if (!c) throw new Error('LangProvider missing');
  return c;
}
