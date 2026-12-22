// Molekuła: WŁASNA WIDOCZNOŚĆ na wydarzeniu - wspólna dla listy uczestników
// i katalogu giełdy spotkań.
//
// KARTA KONTA ZASTĘPUJE PRZEŁĄCZNIK PER WYDARZENIE, NIE STOI OBOK NIEGO. Przy
// ukrytym koncie (`profiles.discoverable = false`) i przy koncie z innego serwisu
// osoba nie wyjdzie na żadną listę, więc przełącznik wydarzenia pokazywałby stan
// bez skutku.
//
// ZGODA JEST PLATFORMOWA, WIĘC SKUTKI STOJĄ PRZED PRZYCISKIEM. Klik na stronie
// jednego wydarzenia zmienia widoczność w całym serwisie - bez tych zdań
// człowiek zgadzałby się na co innego, niż mu powiedziano.
//
// WYPISANIA SIĘ Z WYDARZENIA NIE RUSZAMY. `directory_opt_out` to osobna decyzja:
// kto się wypisał, po włączeniu konta widzi zwykły, wyłączony przełącznik.
import { useId, useRef, type ReactNode } from "react";
import { EyeOff, Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { AppLink } from "@/components/atoms/AppLink";
import { Button } from "@/components/ui/button";
import { useSetDiscoverable } from "@/lib/chat/useSetDiscoverable";
import { ensureI18n as ensureAccountVisibilityI18n } from "@/lib/i18n-account-visibility";
import { PROFILE_PRIVACY_PATH } from "@/lib/profile/routes";

ensureAccountVisibilityI18n();

/**
 * Obszar własnej widoczności: przełącznik wydarzenia albo karta, która go zastępuje.
 *
 * OBSZAR PRZYJMUJE FOKUS PO UDANYM ZAPISIE. Karta znika razem z klikniętym
 * przyciskiem, więc bez tego fokus spadałby na `body`, a czytnik ekranu nie
 * powiedziałby, że w jej miejscu stoi teraz przełącznik.
 */
export function OwnVisibilityArea({
  discoverable,
  accountElsewhere,
  children,
}: {
  /** Zgoda platformowa; `null` = baza jej nie podała, więc zostaje przełącznik. */
  discoverable: boolean | null;
  /** Konto należy do innego serwisu - tutejsze ustawienie niczego nie zmieni. */
  accountElsewhere: boolean;
  /** Przełącznik tego wydarzenia; zapis i podpisy zna ekran, nie ten obszar. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const area = useRef<HTMLDivElement>(null);

  const takeFocus = () => {
    // Zapis trwa rundę po sieci: kto w tym czasie przeszedł dalej, zostaje tam,
    // gdzie jest. `preventScroll` - strona nie ucieka spod palca ani myszy.
    const active = document.activeElement;
    if (active === document.body || area.current?.contains(active)) {
      area.current?.focus({ preventScroll: true });
    }
  };

  return (
    <div
      ref={area}
      role="group"
      aria-label={t("accountVisibility.area")}
      tabIndex={-1}
      className="rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {accountElsewhere ? (
        <AccountElsewhereNotice />
      ) : discoverable === false ? (
        <AccountVisibilityNotice onEnabled={takeFocus} />
      ) : (
        children
      )}
    </div>
  );
}

/** Konto z innego serwisu: samo wyjaśnienie, bo żaden przycisk nic tu nie zmieni. */
function AccountElsewhereNotice() {
  const { t } = useTranslation();
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className="flex items-start gap-3 rounded-[6px] border border-border/70 bg-muted/30 px-4 py-3"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p id={titleId} className="text-sm font-medium text-foreground">
          {t("accountVisibility.elsewhere.title")}
        </p>
        <p className="text-xs text-muted-foreground">{t("accountVisibility.elsewhere.body")}</p>
      </div>
    </section>
  );
}

function AccountVisibilityNotice({ onEnabled }: { onEnabled: () => void }) {
  const { t } = useTranslation();
  const setDiscoverable = useSetDiscoverable();
  const titleId = useId();
  const effectsId = useId();

  const turnOn = () => {
    if (setDiscoverable.isPending) return;
    // `mutateAsync`, nie wywołania zwrotne `mutate`: po udanym zapisie lista
    // odświeża się i zdejmuje tę kartę z ekranu, a wywołania zwrotne `mutate`
    // milkną razem z odmontowanym komponentem.
    setDiscoverable.mutateAsync(true).then(
      () => {
        toast.success(t("accountVisibility.saved"));
        onEnabled();
      },
      () => toast.error(t("accountVisibility.saveError")),
    );
  };

  return (
    <section
      aria-labelledby={titleId}
      className="flex items-start gap-3 rounded-[6px] border border-[var(--brand)]/40 bg-[var(--brand)]/5 px-4 py-3"
    >
      <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-2">
        <p id={titleId} className="text-sm font-medium text-foreground">
          {t("accountVisibility.title")}
        </p>
        <div id={effectsId} className="space-y-1.5 text-xs text-muted-foreground">
          <p>{t("accountVisibility.scope")}</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>{t("accountVisibility.effects.search")}</li>
            <li>{t("accountVisibility.effects.contact")}</li>
            <li>{t("accountVisibility.effects.events")}</li>
            <li>{t("accountVisibility.effects.communities")}</li>
          </ul>
          <p>{t("accountVisibility.reversible")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {/* `aria-disabled`, nie `disabled`: wyłączony przycisk gubi fokus, więc
              po nieudanym zapisie klawiatura nie miałaby czego ponowić. */}
          <Button
            type="button"
            size="sm"
            aria-describedby={effectsId}
            aria-disabled={setDiscoverable.isPending}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={turnOn}
          >
            {t("accountVisibility.turnOn")}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <AppLink href={PROFILE_PRIVACY_PATH}>{t("accountVisibility.privacyLink")}</AppLink>
          </Button>
        </div>
      </div>
    </section>
  );
}
