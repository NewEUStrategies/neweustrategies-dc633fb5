// Cele konwersji Google Ads zdefiniowane jako zdarzenia tagu Google
// (panel Ads -> Cele -> "Konfiguracja za pomoca tagu Google").
//
// Ads generuje dla kazdego celu fragment `gtag('event', '<nazwa>', {})` bez
// `send_to` - takie zdarzenie trafia do WSZYSTKICH skonfigurowanych miejsc
// docelowych tagu (GA4 + Google Ads po zgodzie marketingowej, patrz
// `ga4ConfigureAds`), a Ads dopasowuje je po NAZWIE do celu. Nazwy pochodza
// 1:1 z fragmentow dostarczonych przez wlasciciela (2026-10-22) - zmiana
// litery odcina cel od pomiaru, wiec sa stale i objete testem.
//
// ZGODA. `ga4Event` kieruje zdarzenie wylacznie do miejsc docelowych z wazna
// zgoda (`ga4Client`, od 2026-11-24): Google Ads dostaje je tylko po zgodzie
// marketingowej, GA4 tylko po analitycznej, a bez zadnej zgody zdarzenie nie
// wychodzi. Cel reklamowy nie moze obchodzic decyzji odwiedzajacego.
//
// MOMENT WYZWOLENIA. Konwersje formularza i rejestracji odpalamy WYLACZNIE
// po potwierdzeniu zapisu przez serwer, nigdy na klikniecie "wyslij" -
// inaczej Ads liczylby odrzucone proby.
// Odsłony nie sa celem Ads (zawyzaly kluczowe zdarzenia GA4).

import { ga4Event } from "./ga4Client";
import { trackMetaEvent } from "./metaPixelEvents";
import { trackAdsGoal } from "./adsNativeGoals";

/** "Rejestracja" konta (fragment: ads_conversion_Strona_rejestracji_1). */
export const ADS_GOAL_REGISTRATION = "ads_conversion_Strona_rejestracji_1";
/** "Przeslanie formularza kontaktowego" - wariant strony (fragment: ads_conversion_Formularz_1). */
export const ADS_GOAL_FORM_PAGE = "ads_conversion_Formularz_1";
/** "Przeslanie formularza kontaktowego" - wariant klikniecia (fragment: ads_submit_form). */
export const ADS_GOAL_FORM_SUBMIT = "ads_submit_form";

/**
 * Cel rejestracji konta. Wołac PO udanym `supabase.auth.signUp` (konto
 * utworzone), nigdy na wejscie w formularz ani na klikniecie "Zarejestruj".
 */
export function trackAdsRegistrationGoal(): void {
  ga4Event(ADS_GOAL_REGISTRATION);
  trackMetaEvent("CompleteRegistration", { content_category: "account" });
  trackAdsGoal("account_signup");
}

/**
 * Cele formularza kontaktowego. Wołac PO potwierdzeniu zapisu przez serwer
 * (to samo miejsce co `trackFormConversion`): Ads skonfigurowal ten cel
 * dwoma wariantami - wczytania strony z formularzem i klikniecia - a oba
 * fragmenty maja sie zrealizowac przy faktycznym przeslaniu.
 */
export function trackAdsFormGoals(): void {
  ga4Event(ADS_GOAL_FORM_PAGE);
  ga4Event(ADS_GOAL_FORM_SUBMIT);
}
