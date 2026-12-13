// MAPA POCHODZENIA - "skąd pochodzi ruch i skąd są pozyskani ludzie".
//
// DWA ŹRÓDŁA, BO TO SĄ DWA RÓŻNE PYTANIA i mylenie ich jest łatwe.
// "Ruch" to kraj przeglądarki z nagłówka warstwy brzegowej: mówi, skąd nas
// CZYTAJĄ. "Kontakty CRM" to pole kraju na rekordzie: mówi, skąd są ludzie,
// z którymi coś nas ŁĄCZY. Te zbiory nie muszą się pokrywać i różnica między
// nimi jest samodzielną informacją handlową - stąd przełącznik, a nie dwie
// liczby zsumowane w jedną mapę.
//
// RYSUJE `ChoroplethMap`, czyli ten sam silnik map, co blok danych we wpisie
// i widget buildera. Geometria nie jedzie w bundlu - leży w public/geo/*.json
// i jest dociągana fetchem (patrz nagłówek `ChoroplethMap.tsx`), więc pulpit
// nie płaci za mapę, dopóki jej nie pokaże.
import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-dashboard";

import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { MapFocusPicker } from "@/components/admin/charts/MapFocusPicker";
import { parseMapFocus } from "@/lib/charts/mapFocus";
import { ChoroplethMap } from "@/components/charts/ChoroplethMap";
import { chartLangFrom } from "@/lib/charts/format";
import { defaultDataMapConfig } from "@/lib/charts/parse";
import type { DataMapConfig, MapRegion } from "@/lib/charts/types";
import { countryNamer } from "@/lib/admin/dashboard/labels";
import { formatCount } from "@/lib/admin/dashboard/compare";
import type { DashboardRead } from "@/lib/admin/dashboard/dashboard.functions";
import { DashboardSection } from "./DashboardSection";
import { RankedList } from "./RankedList";
import { SECTION_RESERVE_PX } from "./sectionReserve";

type GeoQuery<T> = {
  data: DashboardRead<{ countries: T[] }> | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: (options?: { cancelRefetch?: boolean }) => void;
};

export interface GeoPanelProps {
  traffic: GeoQuery<{ code: string; sessions: number }>;
  leads: GeoQuery<{ code: string; leads: number }>;
}

const SOURCES = ["traffic", "leads"] as const;
type GeoSource = (typeof SOURCES)[number];

function layerStatus(query: GeoQuery<unknown>) {
  if (query.isError) return "error";
  if (query.isPending) return "pending";
  if (query.data?.available === false) return "unavailable";
  return query.data?.report.countries.length ? "ready" : "empty";
}

const STATUS_DOT: Record<ReturnType<typeof layerStatus>, string> = {
  error: "bg-destructive",
  ready: "bg-emerald-600 dark:bg-emerald-400",
  unavailable: "bg-amber-600 dark:bg-amber-400",
  pending: "bg-muted-foreground",
  empty: "border border-muted-foreground",
};

/** Regiony oferowane na pulpicie - pełna lista `MAP_REGIONS` jest w edytorze bloku. */
const REGIONS: readonly Extract<MapRegion, "europe" | "world">[] = ["europe", "world"];

export function GeoPanel({ traffic, leads }: GeoPanelProps) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const lang = chartLangFrom(i18n.language);
  const nameOf = useMemo(() => countryNamer(lang), [lang]);

  // Domyślnie ŚWIAT, a nie Europa. Mapa Europy ucina kraje spoza niej bez
  // słowa, więc pulpit, który startuje od niej, potrafi zataić, że jedna
  // trzecia ruchu przychodzi z Ameryki - a to jest dokładnie ta informacja,
  // dla której się na mapę patrzy.
  const [focus, setFocus] = useState("");
  const [showDivisions, setShowDivisions] = useState(true);
  const [region, setRegion] = useState<MapRegion>("world");
  const [source, setSource] = useState<GeoSource>("traffic");

  const layer = source === "traffic" ? traffic : leads;
  const statuses: Record<GeoSource, ReturnType<typeof layerStatus>> = {
    traffic: layerStatus(traffic),
    leads: layerStatus(leads),
  };
  const status = statuses[source];
  const hasPreviousData =
    status === "error" && layer.data?.available === true && layer.data.report.countries.length > 0;
  const showMap = status === "ready" || hasPreviousData;

  const rows = useMemo(
    () =>
      source === "traffic"
        ? (traffic.data?.report.countries ?? []).map((c) => ({ code: c.code, value: c.sessions }))
        : (leads.data?.report.countries ?? []).map((c) => ({ code: c.code, value: c.leads })),
    [source, traffic.data, leads.data],
  );

  const total = rows.reduce((sum, r) => sum + r.value, 0);

  const config = useMemo<DataMapConfig>(
    () => ({
      // Na `defaultDataMapConfig()`, nie na literale: pola schematu koloru,
      // klas i podpisu dostają wartości domyślne (skala ciągła, ramp `blue`).
      ...defaultDataMapConfig(),
      region,
      focusCountries: parseMapFocus(focus),
      showDivisions,
      title:
        source === "traffic"
          ? t("adminDashboard.traffic.colSessions")
          : t("adminDashboard.crm.colLeads"),
      description: "",
      unit:
        source === "traffic"
          ? t("adminDashboard.geo.unitSessions")
          : t("adminDashboard.geo.unitLeads"),
      values: rows.filter((r) => r.value > 0).map((r) => ({ id: r.code, value: r.value })),
      showLegend: true,
      // Pulpit nie animuje: odświeża się sam, a mapa wjeżdżająca przy każdym
      // odświeżeniu czytałaby się jako zmiana danych.
      animate: false,
      source: "",
    }),
    [region, source, rows, t, focus, showDivisions],
  );

  return (
    <DashboardSection
      title={t("adminDashboard.geo.title")}
      subtitle={t("adminDashboard.geo.subtitle")}
    >
      <Card className="space-y-3 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div
            role="group"
            aria-label={t("adminDashboard.geo.sourceLabel")}
            className="grid w-full min-w-0 grid-cols-2 gap-1.5 sm:w-auto"
          >
            {SOURCES.map((value) => {
              const label = t(`adminDashboard.geo.source.${value}`);
              const statusId = `${id}-${value}`;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSource(value)}
                  aria-pressed={source === value}
                  aria-label={label}
                  aria-describedby={statusId}
                  className={cn(
                    "min-w-0 rounded-md border px-2.5 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    source === value
                      ? "border-primary/50 bg-muted"
                      : "border-border hover:bg-muted/50",
                  )}
                >
                  <span className="block text-xs font-semibold">{label}</span>
                  <span
                    id={statusId}
                    className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <span
                      className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT[statuses[value]])}
                      aria-hidden="true"
                    />
                    {t(`adminDashboard.geo.status.${statuses[value]}`)}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label={t("adminDashboard.geo.regionLabel")}
            className="inline-flex gap-0.5 rounded-md border border-border p-0.5"
          >
            {REGIONS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setRegion(value);
                  setFocus("");
                }}
                aria-pressed={!focus && region === value}
                className={cn(
                  "min-h-8 rounded px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  !focus && region === value
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                {t(`adminDashboard.geo.region.${value}`)}
              </button>
            ))}
          </div>
        </div>

        {showMap && (
          <MapFocusPicker
            lang={lang}
            value={focus}
            showDivisions={showDivisions}
            onFocusChange={setFocus}
            onDivisionsChange={setShowDivisions}
          />
        )}
        {status !== "ready" && (
          <DashboardSection
            isPending={status === "pending"}
            isError={status === "error"}
            onRetry={() => void layer.refetch({ cancelRefetch: false })}
            unavailable={status === "unavailable"}
            pendingMinHeight={SECTION_RESERVE_PX.geo}
          >
            {status === "empty" && (
              <div className="py-8 text-center">
                <p className="text-sm font-medium">{t("adminDashboard.geo.noGeo")}</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  {source === "traffic"
                    ? t("adminDashboard.geo.noGeoHint")
                    : t("adminDashboard.geo.noLeadsHint")}
                </p>
              </div>
            )}
          </DashboardSection>
        )}

        {hasPreviousData && (
          <p role="status" className="text-xs text-muted-foreground">
            {t("adminDashboard.geo.previousData")}
          </p>
        )}
        {showMap && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ChoroplethMap
              dashboard
              onFocusChange={setFocus}
              config={config}
              lang={lang}
              className="my-0"
            />
            <div className="min-w-0">
              <p className="mb-1 text-xs text-muted-foreground">
                {t("adminDashboard.geo.countriesCounted")}: {formatCount(rows.length, lang)}
              </p>
              <RankedList
                rows={rows.map((r) => ({ id: r.code, label: nameOf(r.code), value: r.value }))}
                labelHeader={t("adminDashboard.geo.colCountry")}
                valueHeader={
                  source === "traffic"
                    ? t("adminDashboard.traffic.colSessions")
                    : t("adminDashboard.crm.colLeads")
                }
                total={total}
                maxRows={10}
              />
            </div>
          </div>
        )}
      </Card>
    </DashboardSection>
  );
}
