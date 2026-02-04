"use client";

import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";
import en from "@/locales/en.json";
import zh from "@/locales/zh.json";

type Locale = "en" | "zh";
type Translations = typeof en;

const translations: Record<Locale, Translations> = { en, zh };

interface I18nContextType {
    locale: Locale;
    t: (key: string) => string;
    setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18nContextType | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
    const [locale, setLocale] = useState<Locale>("zh"); // Default to Chinese

    const t = useCallback(
        (key: string): string => {
            const keys = key.split(".");
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            let value: any = translations[locale];

            for (const k of keys) {
                if (value && typeof value === "object" && k in value) {
                    value = value[k];
                } else {
                    return key; // Return key if translation not found
                }
            }

            return typeof value === "string" ? value : key;
        },
        [locale]
    );

    return (
        <I18nContext.Provider value={{ locale, t, setLocale }}>
            {children}
        </I18nContext.Provider>
    );
}

export function useI18n() {
    const context = useContext(I18nContext);
    if (!context) {
        throw new Error("useI18n must be used within an I18nProvider");
    }
    return context;
}

export function LanguageSwitcher() {
    const { locale, setLocale, t } = useI18n();

    const toggleLanguage = () => {
        setLocale(locale === "en" ? "zh" : "en");
    };

    return (
        <button
            onClick={toggleLanguage}
            className="px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 bg-white/80 hover:bg-white border border-gray-200 rounded-lg shadow-sm transition-all hover:shadow"
        >
            🌐 {t("language.switch")}
        </button>
    );
}
