// Overview /admin/newsletter/overview:
// - KPI grid (subskrybenci, growth, opt-in rate, unsubscribes)
// - Wybor trybu (off/inline/popup/both)
// - Ustawienia logiki (double opt-in, sender name/email, popup triggery)
// - Dual live preview (inline + popup obok siebie)
//
// Zapis: pojedynczy przycisk "Zapisz ustawienia" - Overview edytuje tylko
// warstwe LOGIKI (nie tresci; te siedza w builderze). Zawartosc PL/EN i style
// zyja w /inline i /popup builderach.
//
// ZAPIS GRUPA `overview` (S1 def. 9, D-S1-03). Panel wysylal kiedys CALY
// wiersz ustawien (`rest`), wiec otwarta obok karta popupu cofala zmiane
// nadawcy zrobiona tutaj - i odwrotnie. Teraz edytor trzyma `base` (wiersz,
// od ktorego operator zaczal, z tokenem `updated_at`) i szkic; do serwera idzie
// WYLACZNIE to, co operator zmienil w kolumnach grupy `overview`, a konflikt
// z cudza zmiana INNYCH kolumn scala mutator. Prawdziwy konflikt (ktos zmienil
// te same pola) konczy sie komunikatem z akcja „Wczytaj aktualne" - szkic
// zostaje. Ten sam wzorzec ma `SignupPopupContentSection` (grupa `popup`).
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  useNewsletterSettings,
  newsletterSettingsQueryOptions,
  defaultNewsletterSettings,
  type NewsletterSettings,
  type NewsletterMode,
} from "@/hooks/useNewsletterSettings";
import { newsletterKeys } from "@/lib/newsletter/keys";
import {
  diffNewsletterSettings,
  usePatchNewsletterSettings,
} from "@/lib/newsletter/settingsQueries";
import { SYNC_MESSAGE_KEYS } from "@/lib/billing/planQueries";
import { ensureI18n as ensurePaywallSyncI18n } from "@/lib/i18n-admin-paywall-sync";
import { toastError } from "@/lib/toastError";
import { showSaveError } from "@/components/admin/pricing/saveErrorToast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowUpRight,
  Users,
  MailCheck,
  UserMinus,
  TrendingUp,
  Save,
  Eye,
  Mail,
  Send,
} from "lucide-react";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { NewsletterForm } from "@/components/NewsletterForm";
import { PopupPreview } from "@/components/admin/newsletter/PopupPreview";
import { PopupEventsPanel } from "@/components/admin/newsletter/PopupEventsPanel";
import { kpisFromCounts, kpiWindows } from "@/components/admin/newsletter/overviewKpis";
import { ensureI18n as ensureNewsletterAdminI18n } from "@/lib/i18n-newsletter-admin";

/** Grupa kolumn tego edytora - biala lista po stronie TS i SQL (PLAN S1 §4.2). */
const SETTINGS_GROUP = "overview" as const;

function useKpis() {
  return useQuery({
    queryKey: newsletterKeys.kpis(),
    queryFn: async () => {
      const { recentFrom, previousFrom } = kpiWindows(Date.now());
      // Same liczniki, bez wierszy: API oddaje najwyzej 1000 wierszy, wiec
      // liczenie po stronie przegladarki zanizalo kazda wieksza liste.
      const counter = () =>
        supabase.from("newsletter_subscribers").select("id", { count: "exact", head: true });
      const [subscribed, pending, newRecent, newPrevious, unsubRecent, unsubPrevious] =
        await Promise.all([
          counter().eq("status", "subscribed"),
          counter().eq("status", "pending"),
          counter().gte("created_at", recentFrom),
          counter().gte("created_at", previousFrom).lt("created_at", recentFrom),
          counter().gte("unsubscribed_at", recentFrom),
          counter().gte("unsubscribed_at", previousFrom).lt("unsubscribed_at", recentFrom),
        ]);
      const countOf = (result: { count: number | null; error: Error | null }): number => {
        if (result.error) throw result.error;
        return result.count ?? 0;
      };
      return kpisFromCounts({
        subscribed: countOf(subscribed),
        pending: countOf(pending),
        newRecent: countOf(newRecent),
        newPrevious: countOf(newPrevious),
        unsubscribedRecent: countOf(unsubRecent),
        unsubscribedPrevious: countOf(unsubPrevious),
      });
    },
  });
}

export function OverviewPanel() {
  ensurePaywallSyncI18n();
  ensureNewsletterAdminI18n();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: settings } = useNewsletterSettings();
  const save = usePatchNewsletterSettings(SETTINGS_GROUP);
  const kpis = useKpis();

  // `base` = wiersz z chwili rozpoczecia edycji (z tokenem), `local` = szkic.
  const [base, setBase] = useState<NewsletterSettings | null>(null);
  const [local, setLocal] = useState<NewsletterSettings | null>(null);
  const cur = local ?? defaultNewsletterSettings();
  const upd = (patch: Partial<NewsletterSettings>) =>
    setLocal((prev) => ({ ...(prev ?? cur), ...patch }));

  // „Niezapisane" = realna roznica w kolumnach GRUPY (nie porownanie calych
  // wierszy): zmiana cofnieta do stanu z bazy nie blokuje wyjscia z panelu.
  const isDirty = useMemo(
    () =>
      base !== null &&
      local !== null &&
      Object.keys(diffNewsletterSettings(base, local, SETTINGS_GROUP)).length > 0,
    [base, local],
  );
  useUnsavedChangesGuard(isDirty);

  // Bez niezapisanych zmian szkic idzie za serwerem (swiezy token i cudze
  // zmiany widoczne od razu); ze zmianami - zostaje, inaczej odswiezenie
  // zapytania wycieraloby prace operatora.
  useEffect(() => {
    if (settings && !isDirty) {
      setBase(settings);
      setLocal(settings);
    }
  }, [settings, isDirty]);

  // Akcja toastu konfliktu odpala sie pozniej - czyta stan z chwili klikniecia.
  const latest = useRef({ base, local });
  latest.current = { base, local };

  /**
   * „Wczytaj aktualne": nowa baza = stan serwera, a zmiany operatora (tylko
   * kolumny grupy) nakladamy na nia - widzi cudza zmiane i swoja, i swiadomie
   * zapisuje ponownie juz z aktualnym tokenem.
   */
  const reloadCurrent = async () => {
    try {
      const fresh = await qc.fetchQuery({ ...newsletterSettingsQueryOptions(), staleTime: 0 });
      const { base: from, local: draft } = latest.current;
      const mine = from && draft ? diffNewsletterSettings(from, draft, SETTINGS_GROUP) : {};
      setBase(fresh);
      setLocal({ ...fresh, ...mine });
      toast.info(t("adminPaywall.sync.reloaded"));
    } catch (err) {
      toastError(err, "load");
    }
  };

  const onSave = async () => {
    if (!base || !local) return;
    const draft = local;
    try {
      const result = await save.mutateAsync({
        base,
        draft,
        expectedUpdatedAt: base.updated_at ?? null,
      });
      // Nowa baza = zapisany stan z nowym tokenem: kolejny zapis z tej karty
      // nie zderzy sie z wlasna zmiana.
      setBase({ ...draft, updated_at: result.updatedAt ?? draft.updated_at });
      toast.success(
        result.merged ? t(SYNC_MESSAGE_KEYS.merged) : "Zapisano ustawienia newslettera",
      );
    } catch (err) {
      showSaveError(err, t, () => void reloadCurrent());
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Podsumowanie"
        description="Ustawienia logiki, trybu i podgląd obu wariantów formularza."
        actions={
          <Button onClick={onSave} disabled={!isDirty || save.isPending}>
            <Save className="w-4 h-4 mr-2" />
            {save.isPending ? "Zapisywanie..." : "Zapisz ustawienia"}
          </Button>
        }
      />

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiCard
          icon={Users}
          label="Subskrybenci"
          value={kpis.data?.total ?? "-"}
          hint={kpis.data && `+${kpis.data.new30} w 30 dni`}
          loading={kpis.isLoading}
        />
        <KpiCard
          icon={TrendingUp}
          label="Wzrost 30d"
          value={kpis.data ? `${kpis.data.growthPct}%` : "-"}
          hint={kpis.data && (kpis.data.growthPct >= 0 ? "vs poprzednie 30d" : "spadek vs 30d")}
          tone={kpis.data && kpis.data.growthPct >= 0 ? "up" : "down"}
          loading={kpis.isLoading}
        />
        <KpiCard
          icon={MailCheck}
          label="Opt-in rate"
          value={kpis.data ? `${kpis.data.optInRate}%` : "-"}
          hint={cur.double_opt_in ? "Double opt-in aktywny" : "Bez double opt-in"}
          loading={kpis.isLoading}
        />
        <KpiCard
          icon={UserMinus}
          label="Wypisania 30d"
          value={kpis.data?.unsub30 ?? "-"}
          hint={kpis.data && `${kpis.data.unsubDeltaPct}% vs 30d wczesniej`}
          tone={kpis.data && kpis.data.unsubDeltaPct > 0 ? "down" : "up"}
          loading={kpis.isLoading}
        />
      </section>
      {kpis.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("adminNewsletter.kpiError")}
        </p>
      )}

      <section className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg">Tryb newslettera</h3>
            <p className="text-xs text-muted-foreground">
              Decyduje, ktore formularze pokazuja sie na froncie.
            </p>
          </div>
        </div>
        <ModePicker mode={cur.mode} onChange={(mode) => upd({ mode })} />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <h3 className="font-display text-lg">Ustawienia logiki</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Toggle
              checked={cur.enabled}
              onChange={(v) => upd({ enabled: v })}
              label="Formularz aktywny"
              desc="Globalny wylacznik zapisu do newslettera."
            />
            <Toggle
              checked={cur.double_opt_in}
              onChange={(v) => upd({ double_opt_in: v })}
              label="Double opt-in"
              // I9d-Y2b (D2): zgoda na pomiar działa dopiero po potwierdzeniu
              // przez właściciela skrzynki - tryb DOI decyduje, którą drogą.
              desc="Wymaga potwierdzenia adresu mailem; o zaznaczoną w formularzu zgodę na pomiar zapytamy wtedy na stronie potwierdzenia zapisu. Bez double opt-in zgoda na pomiar zaznaczona w formularzu zadziała dopiero po kliknięciu w osobnej wiadomości z prośbą o potwierdzenie."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Nazwa nadawcy</Label>
              <Input
                aria-label="Nazwa nadawcy"
                value={cur.sender_name ?? ""}
                onChange={(e) => upd({ sender_name: e.target.value || null })}
                placeholder="New European Strategies"
              />
            </div>
            <div>
              <Label>Adres e-mail nadawcy</Label>
              <Input
                aria-label="Adres e-mail nadawcy"
                type="email"
                value={cur.sender_email ?? ""}
                onChange={(e) => upd({ sender_email: e.target.value || null })}
                placeholder="newsletter@twoja-domena.pl"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                Wymaga zweryfikowanej domeny nadawcy.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <h3 className="font-display text-lg">Popup - reguly wyswietlania</h3>
          <Toggle
            checked={cur.popup_enabled}
            onChange={(v) => upd({ popup_enabled: v })}
            label="Wlacz popup"
            desc="Popup respektuje tryb powyzej."
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Trigger</Label>
              <Select
                value={cur.popup_trigger}
                onValueChange={(v) =>
                  upd({ popup_trigger: v as NewsletterSettings["popup_trigger"] })
                }
              >
                <SelectTrigger aria-label="Trigger">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="delay">Po opóźnieniu</SelectItem>
                  <SelectItem value="scroll">Po przewinieciu %</SelectItem>
                  <SelectItem value="exit-intent">Exit-intent</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Częstotliwość (dni)</Label>
              <Input
                aria-label="Częstotliwość (dni)"
                type="number"
                min={0}
                max={365}
                value={cur.popup_frequency_days}
                onChange={(e) => upd({ popup_frequency_days: Number(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Opóźnienie (s)</Label>
              <Input
                aria-label="Opóźnienie (s)"
                type="number"
                min={1}
                max={600}
                value={cur.popup_delay_seconds}
                onChange={(e) => upd({ popup_delay_seconds: Number(e.target.value) || 1 })}
                disabled={cur.popup_trigger !== "delay"}
              />
            </div>
            <div>
              <Label>Próg przewinięcia (%)</Label>
              <Input
                aria-label="Próg przewinięcia (%)"
                type="number"
                min={1}
                max={100}
                value={cur.popup_scroll_percent}
                onChange={(e) => upd({ popup_scroll_percent: Number(e.target.value) || 1 })}
                disabled={cur.popup_trigger !== "scroll"}
              />
            </div>
          </div>
        </div>
      </section>

      <PopupEventsPanel />

      <section className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-muted-foreground" />
          <h3 className="font-display text-lg">Podgląd na żywo</h3>
          <span className="ml-auto text-[11px] uppercase tracking-wider text-muted-foreground">
            Kompozycja: inline + popup
          </span>
        </div>
        <DualPreview settings={cur} />
      </section>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  loading,
}: {
  icon: typeof Users;
  label: string;
  value: number | string;
  hint?: string;
  tone?: "up" | "down";
  loading?: boolean;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
        <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center">
          <Icon className="w-4 h-4 text-primary" />
        </div>
      </div>
      <div className="font-display text-2xl tabular-nums">
        {loading ? <span className="text-muted-foreground text-base">...</span> : value}
      </div>
      {hint && (
        <div
          className={
            "text-[11px] flex items-center gap-1 " +
            (tone === "down"
              ? "text-destructive"
              : tone === "up"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground")
          }
        >
          {tone && <ArrowUpRight className={"w-3 h-3 " + (tone === "down" ? "rotate-90" : "")} />}
          {hint}
        </div>
      )}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  desc,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  desc?: string;
}) {
  return (
    <label className="flex items-start gap-3 p-3 rounded-lg border border-border cursor-pointer hover:bg-muted/40 transition-colors">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        className="mt-0.5"
      />

      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {desc && <div className="text-[11px] text-muted-foreground mt-0.5">{desc}</div>}
      </div>
    </label>
  );
}

const MODE_OPTIONS: { value: NewsletterMode; title: string; desc: string; icon: typeof Mail }[] = [
  { value: "off", title: "Wylaczony", desc: "Zaden formularz nie jest widoczny.", icon: UserMinus },
  { value: "inline", title: "Tylko inline", desc: "Formularz w stopce / w tresci.", icon: Mail },
  { value: "popup", title: "Tylko popup", desc: "Formularz w oknie modalnym.", icon: Send },
  { value: "both", title: "Inline + popup", desc: "Oba warianty aktywne.", icon: MailCheck },
];

function ModePicker({
  mode,
  onChange,
}: {
  mode: NewsletterMode;
  onChange: (m: NewsletterMode) => void;
}) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {MODE_OPTIONS.map((o) => {
        const active = mode === o.value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={
              "text-left p-3 rounded-lg border transition-all " +
              (active
                ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                : "border-border hover:border-primary/40 hover:bg-muted/40")
            }
          >
            <div className="flex items-center gap-2 mb-1">
              <Icon className={"w-4 h-4 " + (active ? "text-primary" : "text-muted-foreground")} />
              <span className="text-sm font-medium">{o.title}</span>
            </div>
            <p className="text-[11px] text-muted-foreground">{o.desc}</p>
          </button>
        );
      })}
    </div>
  );
}

function DualPreview({ settings }: { settings: NewsletterSettings }) {
  const [lang, setLang] = useState<"pl" | "en">("pl");
  const showInline = settings.mode === "inline" || settings.mode === "both";
  const showPopup = settings.mode === "popup" || settings.mode === "both";

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setLang("pl")}
          className={
            "px-2.5 py-1 text-xs rounded-[6px] " +
            (lang === "pl"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground")
          }
        >
          PL
        </button>
        <button
          type="button"
          onClick={() => setLang("en")}
          className={
            "px-2.5 py-1 text-xs rounded-[6px] " +
            (lang === "en"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground")
          }
        >
          EN
        </button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PreviewFrame title="Inline" active={showInline}>
          <div className="p-4">
            {settings.enabled ? (
              <NewsletterForm lang={lang} variant="card" source="admin-preview" />
            ) : (
              <p className="text-center text-sm text-muted-foreground py-8">
                Formularz jest wyłączony.
              </p>
            )}
          </div>
        </PreviewFrame>
        <PreviewFrame title="Popup" active={showPopup}>
          <PopupPreview settings={settings} lang={lang} />
        </PreviewFrame>
      </div>
    </div>
  );
}

function PreviewFrame({
  title,
  active,
  children,
}: {
  title: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border overflow-hidden bg-gradient-to-br from-muted/40 to-muted/10">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/60 bg-background/50">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </span>
        <span
          className={
            "text-[10px] px-2 py-0.5 rounded-[6px] uppercase tracking-wider " +
            (active
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "bg-muted text-muted-foreground")
          }
        >
          {active ? "aktywny" : "wyłączony"}
        </span>
      </div>
      <div className="min-h-[320px]">{children}</div>
    </div>
  );
}
