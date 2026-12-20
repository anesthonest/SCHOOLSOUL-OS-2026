import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  BUILTIN_LANGUAGE_PACKS,
  formatLocaleCurrency,
  formatLocaleDate,
  formatLocaleNumber,
  getAllLanguagePacks,
  getLanguageDirection,
  registerCustomLanguagePack,
  translateWithFallback,
  type LanguagePackDefinition,
  type SupportedLanguageCode,
} from '../i18n/languagePacks';
import { fetchPublicV19Languages } from '../services/v19FrameworkApi';

interface LocalizationContextValue {
  language: SupportedLanguageCode;
  direction: 'ltr' | 'rtl';
  availableLanguages: LanguagePackDefinition[];
  setLanguage: (code: SupportedLanguageCode) => void;
  t: (key: string, fallback?: string) => string;
  formatCurrency: (amount: number, currencyCode?: string) => string;
  formatDate: (date: string | Date, timeZone?: string) => string;
  formatNumber: (value: number) => string;
  registerPack: (pack: LanguagePackDefinition) => void;
}

const STORAGE_KEY = 'schoolsoul_v19_language';

const LocalizationContext = createContext<LocalizationContextValue | null>(null);

export const LocalizationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguageCode>(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(STORAGE_KEY) || 'en';
      }
    } catch {
      // ignore storage errors
    }
    return 'en';
  });
  const [packVersion, setPackVersion] = useState(0);

  // Hydrate server-registered language packs (non-blocking, offline-safe)
  useEffect(() => {
    let cancelled = false;
    fetchPublicV19Languages()
      .then((res) => {
        if (cancelled || !Array.isArray(res?.languages)) return;
        let registered = false;
        for (const lp of res.languages) {
          if (lp?.code && lp?.name) {
            registerCustomLanguagePack({
              code: lp.code,
              name: lp.name,
              nativeName: lp.nativeName || lp.name,
              direction: lp.direction === 'rtl' ? 'rtl' : 'ltr',
              translations: lp.translations || {},
            });
            registered = true;
          }
        }
        if (registered && !cancelled) {
          setPackVersion((v) => v + 1);
        }
      })
      .catch(() => {
        // Offline or unavailable: keep built-in packs seamlessly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const direction = useMemo(() => getLanguageDirection(language), [language, packVersion]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('dir', direction);
      document.documentElement.setAttribute('lang', String(language || 'en'));
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, String(language || 'en'));
      }
    } catch {
      // ignore
    }
  }, [language, direction]);

  const setLanguage = useCallback((code: SupportedLanguageCode) => {
    setLanguageState(String(code || 'en').toLowerCase());
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) => translateWithFallback(language, key, fallback),
    [language, packVersion]
  );

  const formatCurrency = useCallback(
    (amount: number, currencyCode = 'UGX') => formatLocaleCurrency(amount, currencyCode, language),
    [language]
  );

  const formatDate = useCallback(
    (date: string | Date, timeZone?: string) => formatLocaleDate(date, language, timeZone),
    [language]
  );

  const formatNumber = useCallback(
    (value: number) => formatLocaleNumber(value, language),
    [language]
  );

  const registerPack = useCallback((pack: LanguagePackDefinition) => {
    registerCustomLanguagePack(pack);
    setPackVersion((v) => v + 1);
  }, []);

  const availableLanguages = useMemo(
    () => getAllLanguagePacks() || Object.values(BUILTIN_LANGUAGE_PACKS),
    [packVersion]
  );

  const value = useMemo(
    () => ({
      language,
      direction,
      availableLanguages,
      setLanguage,
      t,
      formatCurrency,
      formatDate,
      formatNumber,
      registerPack,
    }),
    [language, direction, availableLanguages, setLanguage, t, formatCurrency, formatDate, formatNumber, registerPack]
  );

  return <LocalizationContext.Provider value={value}>{children}</LocalizationContext.Provider>;
};

export function useLocalization(): LocalizationContextValue {
  const ctx = useContext(LocalizationContext);
  if (!ctx) {
    return {
      language: 'en',
      direction: 'ltr',
      availableLanguages: Object.values(BUILTIN_LANGUAGE_PACKS),
      setLanguage: () => {},
      t: (key, fallback) => translateWithFallback('en', key, fallback),
      formatCurrency: (amount, currencyCode = 'UGX') => formatLocaleCurrency(amount, currencyCode, 'en'),
      formatDate: (date, tz) => formatLocaleDate(date, 'en', tz),
      formatNumber: (n) => formatLocaleNumber(n, 'en'),
      registerPack: () => {},
    };
  }
  return ctx;
}
