'use client';

import { useCallback, useEffect, useState } from 'react';

/** The shopper's language. The operator side (agent, Control Tower, other screens) stays English for the judges. */
export type Lang = 'en' | 'ka';

const KEY = 'ct-lang';

export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem(KEY) === 'ka') setLangState('ka');
  }, []);
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(KEY, l);
    setLangState(l);
  }, []);
  return [lang, setLang];
}

/** Words on the shopper's side of the screen. Bank, shop and agent messages come from the backend already translated. */
export const SHOPPER = {
  en: {
    chat: 'Chat', rules: 'Mandate', signed: 'Signed',
    lookingFor: 'Looking for', mustHave: 'Must have', maxTotal: 'Max total', arrivesBy: 'Arrives by', payWith: 'Pay with', askAbove: 'Ask me above',
    buy: 'Buy', dontBuy: 'Decline', needsOk: 'Needs your OK', signInTbc: 'Sign in TBC', tbcSigning: 'TBC signing',
    savedCard: 'Saved card', installments: 'Installments', withDelivery: 'with delivery', perMonth: '/mo',
    stopped: 'Stopped', stoppedSafely: 'Stopped safely', stoppedText: 'I stopped before buying anything. Nothing was paid.',
    typing: 'The agent is working', headphones: 'Headphones', noiseCancelling: 'Noise cancelling', instructions: 'Your instructions',
  },
  ka: {
    chat: 'ჩატი', rules: 'წესები', signed: 'ხელმოწერილია',
    lookingFor: 'ვეძებ', mustHave: 'აუცილებლად', maxTotal: 'მაქსიმუმ', arrivesBy: 'მიწოდება', payWith: 'გადახდა', askAbove: 'მკითხე, თუ მეტია',
    buy: 'ყიდვა', dontBuy: 'არ ვყიდულობ', needsOk: 'შენი თანხმობა სჭირდება', signInTbc: 'ხელმოწერა TBC-ში', tbcSigning: 'TBC-ის ხელმოწერა',
    savedCard: 'შენახული ბარათი', installments: 'განვადება', withDelivery: 'მიწოდების ჩათვლით', perMonth: ' თვეში',
    stopped: 'შეჩერდა', stoppedSafely: 'უსაფრთხოდ შეჩერდა', stoppedText: 'ყიდვამდე შევჩერდი. არაფერი გადახდილა.',
    typing: 'აგენტი მუშაობს', headphones: 'ყურსასმენები', noiseCancelling: 'ხმაურის ჩახშობა', instructions: 'შენი მოთხოვნა',
  },
} as const;

export type ShopperWords = { [K in keyof typeof SHOPPER.en]: string };
export const shopperWords = (lang: Lang): ShopperWords => SHOPPER[lang];

/** Money as the shopper reads it: "300 GEL" or "300 ლარი". */
export const shopperMoney = (n: number | null | undefined, lang: Lang) =>
  n == null ? '—' : `${Number.isInteger(n) ? n : n.toFixed(2)} ${lang === 'ka' ? 'ლარი' : 'GEL'}`;

/** A short date: "Dec 12" or "12 დეკ." in Georgian. */
export const shopperDay = (iso: string | null | undefined, lang: Lang) =>
  !iso ? '—' : new Date(iso).toLocaleDateString(lang === 'ka' ? 'ka-GE' : [], { month: lang === 'ka' ? 'long' : 'short', day: 'numeric' });
