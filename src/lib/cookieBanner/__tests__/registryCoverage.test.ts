// Pokrycie rejestru elementów danych (deklaracja z art. 13 RODO w banerze
// i w polityce cookies) względem kluczy, które kod NAPRAWDĘ zapisuje.
//
// Trzy klasy błędów, które ten plik zamyka:
//  1. klucz zapisywany przez kod bez wpisu w rejestrze - publiczna tabela go
//     pomija (np. `nes.analytics.*`, którego nie łapał wzorzec `analytics*`);
//  2. kategoria w rejestrze niezgodna z bramką w kodzie - klucz bramkowany
//     zgodą opisany jako niezbędny albo odwrotnie;
//  3. kategoria „funkcjonalne" deklarująca coś, czego przełącznik w banerze
//     nie bramkuje (decyzja właściciela 2026-11-24: ustawienia wybrane
//     kliknięciem są niezbędne, zapisy bez działania - za zgodą funkcjonalną).
import { describe, expect, it } from "vitest";
import * as storageKeys from "@/lib/storageKeys";
import type { StorageKey } from "@/lib/storageKeys";
import { DATA_ELEMENT_REGISTRY, REGISTRY_BY_CATEGORY, classifyKey } from "../registry";
import {
  AUDIO_POSITION_KEY_PREFIX,
  EXPERIMENT_VISITOR_STORAGE_KEY,
  RECENT_SEARCHES_STORAGE_KEY,
} from "@/lib/consent/consentScopedStorage";
import { GPC_COOKIE } from "@/lib/consent/gpc";
import { METERING_VISITOR_COOKIE } from "@/lib/access/visitorToken";
import { THEME_STORAGE_KEY } from "@/lib/theme/themeChoice";
import { CART_STORAGE_KEY } from "@/lib/cart/cartStore";

const isStorageKey = (value: unknown): value is StorageKey =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as StorageKey).key === "string" &&
  Array.isArray((value as StorageKey).legacy);

describe("rejestr obejmuje klucze zapisywane przez kod", () => {
  it("każdy kanoniczny klucz z storageKeys.ts (i jego dawne nazwy) ma wpis w rejestrze", () => {
    const keys = Object.values(storageKeys)
      .filter(isStorageKey)
      .flatMap((k) => [k.key, ...k.legacy]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(classifyKey(key), key).not.toBeNull();
  });

  it.each([
    [GPC_COOKIE, "necessary"],
    [METERING_VISITOR_COOKIE, "necessary"],
    ["nes_cookie_consent", "necessary"],
    ["nes:metering:visitor", "necessary"],
    ["__stripe_mid", "necessary"],
    ["__stripe_sid", "necessary"],
    [THEME_STORAGE_KEY, "necessary"],
    ["audio-rate", "necessary"],
    ["nes:saved-articles", "necessary"],
    ["profile:sidebar", "necessary"],
    ["nes.club.hub.layout.v2", "necessary"],
    [CART_STORAGE_KEY, "necessary"],
    ["nes.analytics.session", "analytics"],
    ["nes.analytics.anon", "analytics"],
    [EXPERIMENT_VISITOR_STORAGE_KEY, "analytics"],
    ["cms_ab_exposure_exp-1", "analytics"],
    ["viewer_hash:v2", "analytics"],
    ["nes:vitals:nav-seen", "analytics"],
    [RECENT_SEARCHES_STORAGE_KEY, "functional"],
    [`${AUDIO_POSITION_KEY_PREFIX}post-1:pl`, "functional"],
    ["nes:nl-popup-session", "analytics"],
    ["nl_popup_last", "necessary"],
    ["cms_popup_last:popup-1", "necessary"],
    ["nl_popup_shown", "marketing"],
    ["cms_popup_shown:popup-1", "marketing"],
    ["overlay:budget:v1", "marketing"],
    ["ad_slideup_dismissed:placement-1", "necessary"],
    ["nes-ad-closed-ad-1", "necessary"],
    ["ad_click", "marketing"],
    ["_ttp", "marketing"],
    ["ttclid", "marketing"],
    ["ttcsid_C1234", "marketing"],
  ] as const)("%s -> %s", (key, category) => {
    expect(classifyKey(key)?.category).toBe(category);
  });
});

describe("kategoria funkcjonalna deklaruje wyłącznie to, co przełącznik bramkuje", () => {
  it("jedynym wpisem są klucze sprzątane po wycofaniu zgody funkcjonalnej", () => {
    const functional = DATA_ELEMENT_REGISTRY.filter((e) => e.category === "functional");
    expect(functional).toHaveLength(1);
    const gated = [RECENT_SEARCHES_STORAGE_KEY, AUDIO_POSITION_KEY_PREFIX];
    for (const pattern of functional[0].match) {
      const stem = pattern.replace(/\*$/, "");
      expect(
        gated.some((key) => key.startsWith(stem) || stem.startsWith(key)),
        pattern,
      ).toBe(true);
    }
    expect(REGISTRY_BY_CATEGORY.functional.map((e) => e.name)).toEqual([functional[0].name]);
  });
});
