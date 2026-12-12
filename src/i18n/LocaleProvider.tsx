import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { t as tPure, type TParams } from "./t";
import type { MessageKey } from "./catalog";
import {
  getLocale,
  resolveInitialLocale,
  setAndPersistLocale,
  setLocaleState,
  subscribeLocale,
} from "./localeStore";
import type { Locale } from "./types";

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: TParams) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export type LocaleProviderProps = {
  children: ReactNode;
  /** Override initial locale (tests). */
  initialLocale?: Locale;
};

export function LocaleProvider({
  children,
  initialLocale,
}: LocaleProviderProps) {
  const [locale, setLocaleReact] = useState<Locale>(() => {
    const resolved = initialLocale ?? resolveInitialLocale();
    setLocaleState(resolved);
    return resolved;
  });

  const setLocale = useCallback((next: Locale) => {
    setAndPersistLocale(next);
  }, []);

  useEffect(() => {
    return subscribeLocale((next) => {
      setLocaleReact(next);
    });
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => tPure(key, locale, params),
    }),
    [locale, setLocale],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used within LocaleProvider");
  }
  return ctx;
}

/** Hook: translate with the reactive locale from context. */
export function useT(): (key: MessageKey, params?: TParams) => string {
  return useLocale().t;
}

/**
 * Translate using the module locale store (non-React / formatters).
 * Prefer useT() inside components so UI re-renders on locale change.
 */
export function tCurrent(key: MessageKey, params?: TParams): string {
  return tPure(key, getLocale(), params);
}
