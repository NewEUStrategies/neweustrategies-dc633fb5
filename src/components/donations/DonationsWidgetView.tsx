// Widget CMS builder: publiczne statystyki darowizn + CTA.
// Dane pobiera server fn `getDonationsPublicStats` (service role, tylko sumy
// w walucie zbiórki; nigdy nie ujawnia donor_email/message). Źródłem jest
// tabela public.donations (filtr status='paid' + tenant). Cel przycisku
// wyznacza konfiguracja modułu przez `DonationCta` -> `resolveDonationTarget`
// (własna kasa /donate albo zbiórka zewnętrzna), nigdy adres wpisany w kodzie.
// Warianty wizualne: hero / progress / stats-strip / compact-card /
// inline-bar / thermometer.
import { useMemo, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useTranslation } from "react-i18next";
import { HandHeart, Heart, Target, TrendingUp, Users } from "@/lib/lucide-shim";
import { DonationCta, type DonationCtaMode } from "./DonationCta";
import { getDonationsPublicStats } from "@/lib/billing/donations.functions";
import { linkHref } from "@/lib/content/linkAddress";
import "@/lib/i18n-donations-widget";
import { uiLocale } from "@/lib/i18n/format";
import { BOX_PADDING, tileGrid } from "@/lib/content-model/tileGrid";

export type DonationsVariant =
  "hero" | "progress" | "stats-strip" | "compact-card" | "inline-bar" | "thermometer";

export interface DonationsWidgetProps {
  variant?: DonationsVariant;
  title?: string;
  subtitle?: string;
  cta?: string;
  href?: string;
  goalCents?: number;
  showMonth?: boolean;
  showCount?: boolean;
  showRecent?: boolean;
  accent?: string;
  /** Zgodność wstecz: `quick` = dawna szybka płatność, dziś link do zbiórki. */
  quickDonate?: boolean;
  /** Tryb akcji: link na /support albo bezpośredni link do zewnętrznej zbiórki. */
  mode?: DonationCtaMode;
  lang?: "pl" | "en";
}

interface StatsShape {
  totalCents: number;
  monthCents: number;
  count: number;
  monthCount: number;
  currency: string;
  recent: { amount_cents: number; currency: string; created_at: string }[];
}

const FALLBACK: StatsShape = {
  totalCents: 0,
  monthCents: 0,
  count: 0,
  monthCount: 0,
  currency: "PLN",
  recent: [],
};

function fmtMoney(cents: number, currency: string, lang: "pl" | "en"): string {
  try {
    return new Intl.NumberFormat(uiLocale(lang), {
      style: "currency",
      currency,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(0)} ${currency}`;
  }
}

function fmtRelative(iso: string, lang: "pl" | "en"): string {
  const then = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (mins < 60) return lang === "pl" ? `${mins} min temu` : `${mins} min ago`;
  if (hours < 24) return lang === "pl" ? `${hours} godz. temu` : `${hours}h ago`;
  return lang === "pl" ? `${days} dni temu` : `${days}d ago`;
}

export function DonationsWidgetView(props: DonationsWidgetProps) {
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = props.lang ?? (i18n.language === "en" ? "en" : "pl");
  const variant: DonationsVariant = props.variant ?? "hero";
  const href = linkHref(props.href) || "/support";
  const cta = props.cta?.trim() || t("donationsWidget.cta");
  const title =
    props.title?.trim() || (lang === "pl" ? "Mecenat obywatelski" : "Citizen patronage");
  const subtitle = props.subtitle?.trim() ?? "";
  const goalCents = Math.max(0, Number(props.goalCents ?? 0) || 0);
  const showMonth = props.showMonth !== false;
  const showCount = props.showCount !== false;
  const showRecent = props.showRecent === true;
  const accent = props.accent?.trim() || "";

  const fetchStats = useServerFn(getDonationsPublicStats);
  const statsQ = useQuery({
    queryKey: ["donations", "public-stats"],
    queryFn: () => fetchStats(),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const stats: StatsShape = statsQ.data ?? FALLBACK;
  // Sumy nie są przeliczane, więc jedyny prawdziwy podpis to waluta zbiórki.
  // Starsze widgety trzymają w treści własną walutę - celowo jej nie czytamy.
  const currency = stats.currency || "PLN";

  // Wspólna konfiguracja akcji darowizny - jeden tryb dla każdego wariantu
  // wizualnego, żeby CTA nie rozjechało się między nimi.
  const actionProps = {
    mode: (props.mode ?? (props.quickDonate === true ? "quick" : "link")) as DonationCtaMode,
  };

  const money = (cents: number) => fmtMoney(cents, currency, lang);
  const progressPct = useMemo(() => {
    if (goalCents <= 0) return 0;
    return Math.min(100, Math.round((stats.totalCents / goalCents) * 100));
  }, [goalCents, stats.totalCents]);

  const accentStyle: CSSProperties = accent
    ? ({ ["--donation-accent" as never]: accent } as CSSProperties)
    : {};

  // -----------------------------------------------------------------------
  // Warianty
  // -----------------------------------------------------------------------
  if (variant === "inline-bar") {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-4 py-3 shadow-sm"
        style={accentStyle}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-primary"
            style={{
              background: accent
                ? `color-mix(in oklab, ${accent} 15%, transparent)`
                : "color-mix(in oklab, var(--primary) 12%, transparent)",
              color: accent || undefined,
            }}
          >
            <HandHeart className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">{title}</div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {t("donationsWidget.total")}: <strong>{money(stats.totalCents)}</strong>
              {showCount && stats.count > 0 && (
                <>
                  {" · "}
                  {stats.count} {t("donationsWidget.donors").toLowerCase()}
                </>
              )}
            </div>
          </div>
        </div>
        <DonationCta
          href={href}
          label={cta}
          className="inline-flex max-w-full items-center justify-center gap-1.5 rounded-[6px] bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          style={accent ? { background: accent, color: "#fff" } : undefined}
          icon={<Heart className="h-3.5 w-3.5" aria-hidden="true" />}
          {...actionProps}
        />
      </div>
    );
  }

  if (variant === "compact-card") {
    return (
      <aside
        className="rounded-xl border border-border/60 bg-card p-5 shadow-sm"
        style={accentStyle}
      >
        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
          <HandHeart className="h-4 w-4" aria-hidden="true" />
          {title}
        </div>
        <div className="mt-3 font-display text-3xl font-bold tabular-nums leading-none">
          {money(stats.totalCents)}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">{t("donationsWidget.total")}</div>
        {showMonth && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {t("donationsWidget.thisMonth")}:{" "}
              <strong className="tabular-nums text-foreground">{money(stats.monthCents)}</strong>
            </span>
          </div>
        )}
        {subtitle && <p className="mt-3 text-sm text-muted-foreground">{subtitle}</p>}
        <DonationCta
          href={href}
          label={cta}
          className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          style={accent ? { background: accent, color: "#fff" } : undefined}
          icon={<Heart className="h-4 w-4" aria-hidden="true" />}
          {...actionProps}
        />
      </aside>
    );
  }

  if (variant === "stats-strip") {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-6 shadow-sm" style={accentStyle}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("donationsWidget.total")}
            </div>
            <div className="font-display text-2xl font-bold">{title}</div>
          </div>
          <DonationCta
            href={href}
            label={cta}
            className="inline-flex items-center gap-1.5 rounded-[6px] bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
            style={accent ? { background: accent, color: "#fff" } : undefined}
            icon={<Heart className="h-4 w-4" aria-hidden="true" />}
            {...actionProps}
          />
        </div>
        <div
          className="mt-5 grid gap-4"
          {...tileGrid(1 + Number(showMonth) + Number(showCount), 150)}
        >
          <StatBox
            icon={<HandHeart className="h-4 w-4" aria-hidden="true" />}
            label={t("donationsWidget.total")}
            value={money(stats.totalCents)}
            accent={accent}
          />
          {showMonth && (
            <StatBox
              icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
              label={t("donationsWidget.thisMonth")}
              value={money(stats.monthCents)}
              accent={accent}
            />
          )}
          {showCount && (
            <StatBox
              icon={<Users className="h-4 w-4" aria-hidden="true" />}
              label={t("donationsWidget.donors")}
              value={String(stats.count)}
              accent={accent}
            />
          )}
        </div>
        {subtitle && <p className="mt-4 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
    );
  }

  if (variant === "progress") {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-6 shadow-sm" style={accentStyle}>
        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
          <Target className="h-4 w-4" aria-hidden="true" />
          {title}
        </div>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
          <div className="font-display text-3xl font-bold tabular-nums">
            {money(stats.totalCents)}
          </div>
          {goalCents > 0 && (
            <div className="text-sm text-muted-foreground tabular-nums">
              {t("donationsWidget.of")} <strong>{money(goalCents)}</strong> ({progressPct}%)
            </div>
          )}
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-foreground/10">
          <div
            className="h-full rounded-full bg-primary transition-all duration-700"
            style={{
              width: `${goalCents > 0 ? progressPct : Math.min(100, stats.count * 5)}%`,
              background: accent || undefined,
            }}
          />
        </div>
        {(showMonth || showCount) && (
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
            {showMonth && (
              <span>
                {t("donationsWidget.thisMonth")}:{" "}
                <strong className="tabular-nums text-foreground">{money(stats.monthCents)}</strong>
              </span>
            )}
            {showCount && (
              <span>
                {t("donationsWidget.donors")}:{" "}
                <strong className="tabular-nums text-foreground">{stats.count}</strong>
              </span>
            )}
          </div>
        )}
        {subtitle && <p className="mt-3 text-sm text-muted-foreground">{subtitle}</p>}
        <DonationCta
          href={href}
          label={cta}
          className="mt-5 inline-flex items-center gap-1.5 rounded-[6px] bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          style={accent ? { background: accent, color: "#fff" } : undefined}
          icon={<Heart className="h-4 w-4" aria-hidden="true" />}
          {...actionProps}
        />
      </div>
    );
  }

  if (variant === "thermometer") {
    return (
      <div
        className="flex flex-wrap items-stretch gap-4 rounded-xl border border-border/60 bg-card p-6 shadow-sm"
        style={accentStyle}
      >
        <div className="relative mx-auto flex h-56 w-14 shrink-0 flex-col justify-end overflow-hidden rounded-full border border-border/60 bg-muted">
          <div
            className="w-full rounded-full bg-primary transition-all duration-700"
            style={{
              height: `${goalCents > 0 ? progressPct : Math.min(100, stats.count * 5)}%`,
              background: accent || undefined,
            }}
          />
          <div className="pointer-events-none absolute inset-x-0 top-2 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {goalCents > 0 ? `${progressPct}%` : ""}
          </div>
        </div>
        <div style={{ flex: "1 1 12rem" }}>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
            <Target className="h-4 w-4" aria-hidden="true" />
            {title}
          </div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums">
            {money(stats.totalCents)}
          </div>
          {goalCents > 0 && (
            <div className="text-sm text-muted-foreground tabular-nums">
              {t("donationsWidget.of")} {money(goalCents)}
            </div>
          )}
          {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
          {showRecent && stats.recent.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              {stats.recent.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <span className="tabular-nums">{money(r.amount_cents)}</span>
                  <span>{fmtRelative(r.created_at, lang)}</span>
                </li>
              ))}
            </ul>
          )}
          <DonationCta
            href={href}
            label={cta}
            className="mt-4 inline-flex items-center gap-1.5 rounded-[6px] bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
            style={accent ? { background: accent, color: "#fff" } : undefined}
            icon={<Heart className="h-4 w-4" aria-hidden="true" />}
            {...actionProps}
          />
        </div>
      </div>
    );
  }

  // Domyślny: hero
  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm"
      style={{ ...accentStyle, padding: BOX_PADDING }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full opacity-20 blur-3xl"
        style={{
          background: accent || "var(--primary)",
        }}
      />
      <div className="relative flex flex-wrap items-center gap-6">
        <div className="min-w-0" style={{ flex: "1 1 16rem" }}>
          <div className="inline-flex items-center gap-2 rounded-[6px] border border-border/60 bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
            <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
            {title}
          </div>
          {subtitle && <p className="mt-3 max-w-xl text-base text-muted-foreground">{subtitle}</p>}
          <div className="mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <div>
              <div className="font-display text-4xl font-black tabular-nums sm:text-5xl">
                {money(stats.totalCents)}
              </div>
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("donationsWidget.total")}
              </div>
            </div>
            {showMonth && (
              <div>
                <div className="font-display text-xl font-bold tabular-nums">
                  {money(stats.monthCents)}
                </div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("donationsWidget.thisMonth")}
                </div>
              </div>
            )}
            {showCount && (
              <div>
                <div className="font-display text-xl font-bold tabular-nums">{stats.count}</div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("donationsWidget.donors")}
                </div>
              </div>
            )}
          </div>
          {goalCents > 0 && (
            <div className="mt-4 max-w-sm">
              <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-700"
                  style={{
                    width: `${progressPct}%`,
                    background: accent || undefined,
                  }}
                />
              </div>
              <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                {progressPct}% {t("donationsWidget.of")} {money(goalCents)}
              </div>
            </div>
          )}
        </div>
        <div>
          <DonationCta
            href={href}
            label={cta}
            className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-[6px] bg-primary px-6 py-3 text-center text-base font-semibold text-primary-foreground shadow-md transition hover:opacity-90"
            style={accent ? { background: accent, color: "#fff" } : undefined}
            icon={<Heart className="h-4 w-4" aria-hidden="true" />}
            {...actionProps}
          />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function StatBox({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-background/60 p-4">
      <div
        className="flex flex-wrap items-center gap-x-1.5 text-xs uppercase tracking-wide text-muted-foreground"
        style={accent ? { color: accent } : undefined}
      >
        {icon}
        {label}
      </div>
      <div className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}
