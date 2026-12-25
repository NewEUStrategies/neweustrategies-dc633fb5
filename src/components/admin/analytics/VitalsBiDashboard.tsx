/**
 * Web Vitals BI dashboard.
 *
 * Uses the already-aggregated `getVitalsSummary` server function (no extra
 * round-trips - the report includes metrics, per-path breakdown, and daily
 * p75 trends). Adds a second call over the previous window for KPI deltas.
 *
 * Charts:
 *   1. KPI row: LCP / INP / CLS / FCP / TTFB p75 with delta vs previous period
 *      and per-metric sparkline built from the daily trend.
 *   2. Trend line per metric with markArea bands showing the Good / Needs
 *      improvement / Poor thresholds - one card per metric so the eye can read
 *      each threshold without a shared axis.
 *   3. Stacked rating bar per metric (good / needs / poor sample counts).
 *   4. Treemap of paths by sample volume, colour-coded by LCP p75.
 *   5. Rating pie of the whole window.
 *
 * STANY, KTÓRE NIE SĄ POMIAREM. Panel rozdziela „trwa pomiar", „odczyt padł"
 * i „okno zostało odczytane i jest w nim pusto" na trzy różne karty ze
 * słownika `adminAnalytics.common.*`. Jeden komunikat na trzy stany kazał
 * administratorowi szukać problemu po stronie ruchu także wtedy, gdy padł
 * odczyt tabeli albo gdy raport jeszcze nie dojechał.
 *
 * ALTERNATYWA TEKSTOWA. Rysunek nigdy nie jest jedyną drogą do liczby, więc
 * silnik rysuje tabelę tych samych danych przy KAŻDYM rodzaju - karta nie musi
 * jej budować i nie da się jej pominąć z zewnątrz. `csv` zostaje wyłącznie
 * ŹRÓDŁEM EKSPORTU: plik bywa bogatszy od rysunku, bo niesie kolumny, których
 * wykres nie koduje.
 *
 * KOLORY SĄ SPRAWĄ SILNIKA. Panel nie wpisuje ani jednej wartości barwy: seria
 * dostaje NUMER SLOTU palety, a jak ten slot wygląda - w jasnym motywie,
 * w ciemnym, przy symulacji daltonizmu - rozstrzyga arkusz. Poprzedni silnik
 * malował kanwą, a kanwa zmiennych CSS nie rozwiązuje, więc każdy kolor
 * musiał najpierw przejść przez osobny magazyn rozwiązanych tokenów - i każdy
 * panel miał okazję rozwiązać go inaczej niż sąsiad.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-analytics";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { biChart } from "./biChart";
import { getVitalsSummary, type VitalsSummaryResult } from "@/lib/observability/vitals.functions";
import { useCurrentTenantId } from "@/lib/tenant";
import {
  VITAL_THRESHOLDS,
  VITAL_THRESHOLD_SOURCES,
  vitalUnit,
  type VitalName,
} from "@/lib/observability/vitalsThresholds";
import { chartLangFrom } from "@/lib/charts/format";
import { ChartCard } from "./ChartCard";
import type { ChartDrillDetail } from "./ChartDrillDialog";
import type { ChartSelection } from "@/lib/charts/selection";
import { KpiTile } from "./KpiTile";
import { VitalsRecommendations } from "./VitalsRecommendations";
import { TimeRangeFilter, buildPresetRange, type TimeRangeValue } from "./TimeRangeFilter";

const METRIC_ORDER: VitalName[] = ["LCP", "INP", "CLS", "FCP", "TTFB"];

/** Kształt `csv` przyjmowany przez `ChartCard` (eksport + tabela danych). */
interface ChartCsv {
  filename: string;
  headers: string[];
  rows: ReadonlyArray<ReadonlyArray<unknown>>;
}

function fmtValue(metric: VitalName, v: number): string {
  if (!Number.isFinite(v)) return "-";
  if (metric === "CLS") return v.toFixed(3);
  if (v >= 1000) return `${(v / 1000).toFixed(2)} s`;
  return `${Math.round(v)} ms`;
}

/**
 * Iskra pod kafelkiem KPI: TYLKO dni, w których metryka ma pomiar.
 *
 * Dzień bez ani jednej próbki WYPADA z serii, a nie zjeżdża do zera - tak samo
 * jak na dużym wykresie trendu, który z tego samego pola robi `?? null`.
 * Podstawione zero rysowałoby nurkowanie czasu ładowania do zera, czyli sukces
 * tam, gdzie po prostu nie było pomiaru; `Number.isFinite` tego nie łapie, bo
 * zero jest liczbą skończoną. `KpiTileProps.series` przyjmuje `number[]`, więc
 * luki nie da się w niej wyrazić inaczej niż pominięciem punktu - iskra jest
 * wskaźnikiem KSZTAŁTU, nie datowanym wykresem.
 */
function sparkForMetric(report: VitalsSummaryResult, metric: VitalName): number[] {
  return report.trends
    .map((point) => point.p75[metric])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
}

export function VitalsBiDashboard() {
  const { t, i18n } = useTranslation();
  const chartLang = chartLangFrom(i18n.language);
  const fetchVitals = useServerFn(getVitalsSummary);
  const tenantId = useCurrentTenantId();
  const [range, setRange] = useState<TimeRangeValue>(() => buildPresetRange("7d"));

  const curQ = useQuery({
    // NAJEMCA W KLUCZU, nie tylko granice okna. Bez niego izolację trzymał
    // wyłącznie znacznik z `Date.now()` w `buildPresetRange`, więc dwa panele
    // policzone w tej samej chwili (przełączenie warsztatu w jednej klatce)
    // dostawały ten sam wpis cache, a przy `staleTime` react-query nie ponawiał
    // zapytania - warsztat B widziałby ścieżki warsztatu A i to bez ani jednego
    // żądania w sieci.
    queryKey: ["vitals-bi", tenantId ?? "", range.presetId, range.sinceIso, range.untilIso],
    queryFn: () => fetchVitals({ data: { sinceIso: range.sinceIso, untilIso: range.untilIso } }),
    // Zapytanie czeka na rozwiązanie najemcy - odczyt puszczony przedwcześnie
    // wpadłby do cache pod kluczem z pustym warsztatem.
    enabled: Boolean(tenantId),
    staleTime: 60_000,
  });
  const report = curQ.data;
  // POMIAR W TOKU to także nierozwiązany najemca: zapytanie jest wtedy
  // wstrzymane, więc `isLoading` z react-query jest fałszywe, a panel nadal
  // nie ma CZEGO pokazać.
  // `isPending`, nie `isLoading`: odczyt wstrzymany brakiem sieci też nic nie zmierzył.
  const isMeasuring = !tenantId || curQ.isPending;
  const readError = curQ.error;
  const readReason =
    readError instanceof Error && readError.message
      ? readError.message
      : t("adminAnalytics.common.unknownReason");
  const isFetching = curQ.isFetching;

  const metricsByName = useMemo(() => {
    const map = new Map<VitalName, NonNullable<typeof report>["metrics"][number]>();
    for (const m of report?.metrics ?? []) map.set(m.metric, m);
    return map;
  }, [report]);

  /**
   * Trend p75 jednej metryki.
   *
   * PROGI SCHODZĄ Z RYSUNKU DO PODPISU, i to jest zmiana świadoma. Poprzednia
   * wersja malowała trzy pasy tła (`markArea`) i dwie linie progu
   * (`markLine`) kreskowane - czyli pięć elementów nie-danych na wykresie
   * o jednej serii. Specyfikacja mówi o tym wprost dwa razy: rusztowanie ma
   * być ciągłe i ciche, a kreskowanie zostaje wyłącznie teksturą strefy
   * prognozy. Sam próg jest LICZBĄ, a nie kształtem - i jako liczba stoi teraz
   * w stopce karty, gdzie czyta się go dokładnie, zamiast szacować z krawędzi
   * pasa.
   */
  const trendConfig = (metric: VitalName) => {
    const trend = (report?.trends ?? []).map(
      (d) => [d.day, d.p75[metric] ?? null] as [string, number | null],
    );
    return biChart({
      kind: "line",
      categories: trend.map((d) => d[0].slice(5)),
      series: [{ name: `${metric} p75`, values: trend.map((d) => d[1]) }],
      // CLS jest BEZWYMIAROWE - jednostka „ms" przy nim byłaby zdaniem
      // fałszywym o każdej liczbie na osi.
      unit: metric === "CLS" ? "" : " ms",
      sampleSize: trend.filter((d) => d[1] !== null).length,
      showLegend: false,
      smoothing: 0,
    });
  };

  /**
   * Liczba próbek Good / Needs / Poor per metryka.
   *
   * SLOTY PALETY, NIE TOKENY ZNAKU. Poprzednia wersja brała `theme.success`,
   * `theme.warning` i `theme.danger` - czyli kolory ZNAKU wartości (dodatnia /
   * ujemna). Tu nie ma znaku: „Poor" nie jest wartością ujemną, tylko trzecim
   * stopniem skali porządkowej. Sloty 3 / 2 / 6 (szałwia, ochra, terakota)
   * czyta się jako tę samą progresję, a mają policzony kontrast w obu motywach
   * i rozdzielność przy deuteranopii - czego para „zieleń kontra czerwień"
   * z definicji nie ma.
   */
  const ratingStackConfig = useMemo(() => {
    const metrics = METRIC_ORDER.filter((m) => metricsByName.has(m));
    return biChart({
      kind: "bar",
      stacked: true,
      categories: [...metrics],
      series: [
        {
          name: t("adminAnalytics.drillDialog.rating.good"),
          values: metrics.map((m) => metricsByName.get(m)?.good ?? 0),
          colorSlot: 3,
        },
        {
          name: t("adminAnalytics.drillDialog.rating.needs"),
          values: metrics.map((m) => metricsByName.get(m)?.needsImprovement ?? 0),
          colorSlot: 2,
        },
        {
          name: t("adminAnalytics.drillDialog.rating.poor"),
          values: metrics.map((m) => metricsByName.get(m)?.poor ?? 0),
          // SKALA OCENY, nie kategorie: zielony - pomarańczowy - CZERWONY.
          // Wcześniej najgorszy poziom szedł terakotą, bo czerwieni w palecie
          // nie było; teraz jest (#cd393b) i skala kończy się kolorem, który
          // czytelnik odczyta jako "źle" bez czytania legendy.
          colorSlot: 12,
        },
      ],
    });
  }, [metricsByName, t]);

  /**
   * Ścieżki: liczba próbek wobec LCP p75. BYŁA TU TREEMAPA i to jest podmiana
   * formy, nie przeniesienie jeden do jednego - z trzema powodami.
   *
   * 1. Treemapa koduje wielkość POWIERZCHNIĄ, a powierzchnia jest kanałem
   *    najmniej precyzyjnym z wszystkich, jakimi dysponuje wykres; ten sam
   *    zbiór na długości czyta się o rząd wielkości dokładniej.
   * 2. Kafle miały DWA kodowania naraz (wielkość = próbki, kolor = LCP), więc
   *    czytelnik i tak musiał zestawiać dwie zmienne - a od tego jest rozrzut,
   *    i to jest jego jedyne zadanie.
   * 3. Pytanie panelu brzmi „którą ścieżkę naprawiać najpierw". Odpowiedź to
   *    prawy górny róg rozrzutu: dużo próbek ORAZ wysokie LCP. Na treemapie
   *    ta sama odpowiedź wymagała porównania pola kafla z jego odcieniem.
   *
   * Etykiety niosą PEŁNE ścieżki, nie ucięte do 26 znaków: skrócenie było
   * ustępstwem na rzecz miejsca w kaflu, a okno szczegółów potrzebuje ścieżki
   * prawdziwej.
   */
  const pathScatterConfig = useMemo(() => {
    const paths = (report?.paths ?? []).slice(0, 25);
    const lcp = (p: (typeof paths)[number]): number | null =>
      p.metrics.find((m) => m.metric === "LCP")?.p75 ?? null;
    return biChart({
      kind: "scatter",
      categories: paths.map((p) => p.path),
      series: [
        {
          name: t("adminAnalytics.vitals.samplesLabel"),
          values: paths.map((p) => p.total),
        },
        { name: "LCP p75", values: paths.map(lcp) },
      ],
      unit: " ms",
      // LICZBA PUNKTÓW W CHMURZE, nie suma odczytów RUM - i to jest różnica
      // merytoryczna, nie kosmetyczna. Silnik porównuje `sampleSize`
      // z liczebnością każdej niepustej chmury i zapala defekt uczciwości,
      // gdy podpis mówi o innym badaniu niż rysunek. Obserwacją jest tu
      // ŚCIEŻKA (jeden punkt = jedna podstrona), a nie pojedynczy odczyt -
      // suma `total` szłaby w tysiące przy kilkunastu punktach na rysunku.
      //
      // Liczymy tylko ścieżki z PARĄ KOMPLETNĄ: bez LCP p75 nie ma współrzędnej
      // pionowej, więc taka ścieżka wypada z chmury i nie wolno jej liczyć
      // w podpisie.
      sampleSize: paths.filter((p) => lcp(p) !== null).length,
    });
  }, [report, t]);

  /**
   * Sumy kubełków w całym oknie. `?? 0` PRZY KAŻDYM SKŁADNIKU, tak samo jak
   * przy słupkach i w eksporcie: gołe dodawanie zamieniało jeden brakujący
   * kubełek w `NaN`, a `NaN` szedł do wszystkich trzech wycinków pierścienia
   * i do jego podpisu. Operator widział wtedy na jednym wykresie uczciwe zera,
   * a na sąsiednim - „NaN próbek", czyli dwa sprzeczne stany tego samego
   * pomiaru obok siebie, bez sposobu rozstrzygnięcia który jest prawdziwy.
   * Pierścień i jego tabela muszą podać te same trzy liczby, więc strażnik
   * stoi we WSZYSTKICH trzech miejscach, w których one powstają.
   */
  const ratingTotals = useMemo(() => {
    const rows = report?.metrics ?? [];
    return {
      good: rows.reduce((acc, m) => acc + (m.good ?? 0), 0),
      ni: rows.reduce((acc, m) => acc + (m.needsImprovement ?? 0), 0),
      poor: rows.reduce((acc, m) => acc + (m.poor ?? 0), 0),
    };
  }, [report]);

  /**
   * Struktura ocen w całym oknie - PIERŚCIEŃ, bo to rodzaj, który ten silnik
   * rysuje z tabelą klucza zamiast legendy.
   *
   * Legenda z próbkami stała poprzednio po prawej stronie koła i przy tej
   * szerokości karty WCHODZIŁA NA ŁUK - trzy napisy na pierścieniu, czyli
   * dokładnie ten defekt czytelności, dla którego specyfikacja zamieniła
   * legendę na tabelę klucza z udziałem i wartością bezwzględną w wierszu.
   */
  const overallDonutConfig = useMemo(() => {
    const { good, ni, poor } = ratingTotals;
    return biChart({
      kind: "donut",
      categories: [
        t("adminAnalytics.drillDialog.rating.good"),
        t("adminAnalytics.drillDialog.rating.needs"),
        t("adminAnalytics.drillDialog.rating.poor"),
      ],
      series: [{ name: t("adminAnalytics.vitals.samplesWord"), values: [good, ni, poor] }],
      sampleSize: good + ni + poor,
    });
  }, [ratingTotals, t]);

  // Drill-down: click a chart element to inspect the underlying sample.
  const activeMetrics = useMemo(
    () => METRIC_ORDER.filter((m) => metricsByName.has(m)),
    [metricsByName],
  );

  // ---- Źródła eksportu dla OŚMIU wykresów ---------------------------------
  // Tabelę danych rysuje silnik, więc `csv` nie jest już alternatywą tekstową,
  // tylko ŹRÓDŁEM PLIKU - i dlatego bywa bogatszy od rysunku.
  //
  // KOLUMNY IDĄ ZA TYM, CO JEST NA DANYM WYKRESIE, nie za kształtem raportu:
  // trend ma dzień i p75 tej jednej metryki, słupki ratingów - trzy kubełki
  // próbek per metryka, koło - te same trzy kubełki dla całego okna, treemapa -
  // ścieżkę, liczbę próbek i LCP p75 (czyli wielkość i kolor kafla).
  //
  // WARTOŚCI p75 JADĄ W JEDNOSTCE METRYKI (`fmtValue`), tak jak na osi i w
  // podpowiedzi: sama liczba „2100" nie mówi, czy to milisekundy, sekundy, czy
  // bezwymiarowy CLS, a tabela jest jedynym miejscem, w którym nie ma osi z
  // formaterem. Dzień BEZ PRÓBKI dostaje `null`, czyli kreskę w tabeli i pustą
  // komórkę w CSV - nigdy zera, bo zero na pulpicie wydajności czyta się jako
  // „idealnie" (ta sama reguła co `?? null` na wykresie trendu).
  const dayHeader = t("adminAnalytics.gsc.csvHeaders.date");
  const samplesHeader = t("adminAnalytics.vitals.samplesLabel");
  const ratingHeaders = [
    t("adminAnalytics.drillDialog.rating.good"),
    t("adminAnalytics.drillDialog.rating.needs"),
    t("adminAnalytics.drillDialog.rating.poor"),
  ];

  const trendCsv = (metric: VitalName): ChartCsv => ({
    filename: `vitals-trend-${metric.toLowerCase()}`,
    headers: [dayHeader, `${metric} p75`],
    rows: (report?.trends ?? []).map((point) => {
      const v = point.p75[metric];
      return [point.day, typeof v === "number" && Number.isFinite(v) ? fmtValue(metric, v) : null];
    }),
  });

  const ratingStackCsv: ChartCsv = {
    filename: "vitals-ratings",
    // Kolejność wierszy to kolejność osi X (`METRIC_ORDER`), nie kolejność
    // odpowiedzi serwera - inaczej tabela czyta się jak inny pomiar niż słupki.
    headers: [t("adminAnalytics.drillDialog.metrics"), ...ratingHeaders],
    rows: activeMetrics.map((metric) => {
      const m = metricsByName.get(metric);
      return [metric, m?.good ?? 0, m?.needsImprovement ?? 0, m?.poor ?? 0];
    }),
  };

  const overallCsv: ChartCsv = {
    filename: "vitals-rating-overall",
    headers: ratingHeaders,
    // Bez ani jednej metryki w raporcie trzy kubełki są ZEROWE, nie zmierzone -
    // tabela trzech zer udawałaby pomiar, więc wtedy nie ma jej wcale.
    rows:
      (report?.metrics ?? []).length === 0
        ? []
        : [[ratingTotals.good, ratingTotals.ni, ratingTotals.poor]],
  };

  const pathsCsv: ChartCsv = {
    filename: "vitals-paths",
    headers: [t("adminAnalytics.vitals.scopePath"), samplesHeader, "LCP p75"],
    // PEŁNA ścieżka, nie skrócona etykieta kafla: tabela jest też materiałem do
    // eksportu, a przycięty adres nie identyfikuje podstrony.
    rows: (report?.paths ?? []).slice(0, 25).map((p) => {
      const lcp = p.metrics.find((m) => m.metric === "LCP")?.p75 ?? 0;
      return [p.path, p.total, lcp ? fmtValue("LCP", lcp) : null];
    }),
  };

  const buildTrendClick =
    (metric: VitalName) =>
    (sel: ChartSelection): ChartDrillDetail | null => {
      const idx = sel.categoryIndex ?? -1;
      const trend = report?.trends[idx];
      const val = trend?.p75[metric] ?? null;
      if (!trend || val === null || val === undefined) return null;
      const [g, poor] = VITAL_THRESHOLDS[metric];
      const tone: "good" | "warn" | "bad" = val <= g ? "good" : val <= poor ? "warn" : "bad";
      const ratingKey = tone === "good" ? "good" : tone === "warn" ? "needs" : "poor";
      return {
        title: `${metric} p75`,
        subtitle: t("adminAnalytics.vitals.trendSubtitle"),
        date: trend.day,
        metrics: [
          { label: `${metric} p75`, value: fmtValue(metric, val), tone },
          {
            label: t("adminAnalytics.drillDialog.rating.good"),
            value: `<= ${fmtValue(metric, g)}`,
            tone: "good",
          },
          {
            label: t("adminAnalytics.drillDialog.rating.poor"),
            value: `> ${fmtValue(metric, poor)}`,
            tone: "bad",
          },
          {
            label: t("adminAnalytics.vitals.samplesLabel"),
            value: t(`adminAnalytics.drillDialog.rating.${ratingKey}`),
            tone,
          },
        ],
      };
    };

  const ratingStackClick = (sel: ChartSelection): ChartDrillDetail | null => {
    const idx = sel.categoryIndex ?? -1;
    const metric = activeMetrics[idx];
    const m = metric ? metricsByName.get(metric) : undefined;
    if (!metric || !m) return null;
    return {
      title: metric,
      subtitle: sel.seriesName ?? t("adminAnalytics.vitals.ratingsSubtitle"),
      metrics: [
        { label: t("adminAnalytics.drillDialog.rating.good"), value: String(m.good), tone: "good" },
        {
          label: t("adminAnalytics.drillDialog.rating.needs"),
          value: String(m.needsImprovement),
          tone: "warn",
        },
        { label: t("adminAnalytics.drillDialog.rating.poor"), value: String(m.poor), tone: "bad" },
        { label: "p75", value: fmtValue(metric, m.p75) },
      ],
    };
  };

  const pathScatterClick = (sel: ChartSelection): ChartDrillDetail | null => {
    // Etykieta punktu NIESIE PEŁNĄ ŚCIEŻKĘ - rozrzut nie skraca jej pod
    // rozmiar kafla, więc okno szczegółów dostaje adres, a nie jego początek.
    const p = (report?.paths ?? []).find((x) => x.path === sel.category);
    if (p === undefined) return null;
    const d = {
      fullPath: p.path,
      value: p.total,
      lcp: p.metrics.find((m) => m.metric === "LCP")?.p75 ?? 0,
    };
    const [g, poor] = VITAL_THRESHOLDS.LCP;
    const lcp = d.lcp ?? 0;
    const tone: "good" | "warn" | "bad" | "neutral" = !lcp
      ? "neutral"
      : lcp <= g
        ? "good"
        : lcp <= poor
          ? "warn"
          : "bad";
    // OCENA MA NOŚNIK TEKSTOWY, nie tylko klasę koloru (WCAG 1.4.1). Bliźniacze
    // drążenie trendu (`buildTrendClick`) podaje ocenę napisem i dokłada kolor
    // jako wzmocnienie; tutaj przez chwilę było odwrotnie - różnica między
    // ścieżką szybką a wolną dojeżdżała jako zieleń kontra amber i nic więcej,
    // czyli dla czytnika ekranu oba okna były identyczne, a przy deuteranopii
    // nieodróżnialne. Napis idzie z TEGO SAMEGO zestawu kluczy co u bliźniaka
    // (`drillDialog.rating.*`), bo to ten sam komunikat w tym samym oknie;
    // `common.rating*` to całe zdania („Ocena: dobrze") pod dostępną nazwę
    // kafla, nie pod wiersz siatki metryk.
    const ratingKey =
      tone === "neutral" ? null : tone === "good" ? "good" : tone === "warn" ? "needs" : "poor";
    return {
      title: d.fullPath,
      subtitle: t("adminAnalytics.vitals.pathsSubtitle"),
      url: d.fullPath,
      urlLabel: d.fullPath,
      metrics: [
        { label: t("adminAnalytics.vitals.samplesLabel"), value: String(d.value ?? 0) },
        {
          label: "LCP p75",
          value: lcp ? fmtValue("LCP", lcp) : "-",
          tone,
          // Ścieżka bez ani jednej próbki LCP nie ma oceny - `hint` zostaje
          // pusty, bo wpisany tam wyraz byłby oceną pomiaru, którego nie było.
          hint: ratingKey ? t(`adminAnalytics.drillDialog.rating.${ratingKey}`) : undefined,
        },
      ],
      links: [
        {
          href: d.fullPath,
          label: t("adminAnalytics.drillDialog.openInNewTab"),
          external: false,
        },
      ],
    };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <TimeRangeFilter value={range} onChange={setRange} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void curQ.refetch({ cancelRefetch: true })}
          disabled={isFetching}
          className="h-7"
          aria-label={t("adminAnalytics.vitals.refreshAria")}
          title={
            curQ.dataUpdatedAt
              ? t("adminAnalytics.vitals.lastRefresh", {
                  time: new Date(curQ.dataUpdatedAt).toLocaleTimeString(),
                })
              : t("adminAnalytics.common.refresh")
          }
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetching ? "animate-spin" : ""}`} />
          {isFetching ? t("adminAnalytics.vitals.refreshing") : t("adminAnalytics.common.refresh")}
        </Button>
        {/* LICZNIK PRÓBEK JEST TWIERDZENIEM O POMIARZE - stoi tylko po udanym
            odczycie. `report?.windowTotal ?? 0` malował „Próbek w oknie: 0"
            w trakcie pomiaru i OBOK karty „Awaria odczytu", czyli zero tam,
            gdzie pomiaru nie było. */}
        {report && !readError ? (
          <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
            <Gauge className="w-3 h-3" />{" "}
            {t("adminAnalytics.vitals.samplesInWindow", { count: report.windowTotal })}
            {report.capped ? t("adminAnalytics.vitals.cappedNote") : ""}
          </div>
        ) : null}
        {isMeasuring ? (
          <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" /> {t("adminAnalytics.common.loading")}
          </span>
        ) : null}
      </div>

      {/* TRZY STANY, TRZY KARTY - nie jeden komunikat na trzy sytuacje.
          „Brak probek RUM w wybranym oknie" jest TWIERDZENIEM O POMIARZE i wolno
          je postawić dopiero wtedy, gdy pomiar sie odbyl. Do 2026-09-02 ten sam
          napis obsługiwał także „jeszcze nie wiem" i „odczyt padl", a doklejona
          do niego instrukcja („otwórz kilka podstron") kazała administratorowi
          szukać problemu po stronie RUCHU również wtedy, gdy padł odczyt tabeli
          `web_vitals` albo gdy raport po prostu nie dojechal. Kolejność galezi
          jest istotna: pomiar w toku wyprzedza awarie, bo `error` z poprzedniego
          okna przeżywa start nowego zapytania. */}
      {isMeasuring ? (
        <Card className="p-6 text-sm text-muted-foreground space-y-1">
          <div className="inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t("adminAnalytics.common.measuring")}
          </div>
          <p className="text-xs">{t("adminAnalytics.common.measuringHint")}</p>
        </Card>
      ) : readError ? (
        <Card role="alert" className="p-6 text-sm space-y-1 border-destructive/40 bg-destructive/5">
          <div className="font-medium text-destructive">
            {t("adminAnalytics.common.readFailedReason", { reason: readReason })}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("adminAnalytics.common.readFailedHint")}
          </p>
        </Card>
      ) : !report || report.total === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          {t("adminAnalytics.vitals.noSamples")}
        </Card>
      ) : (
        <>
          {/* KPI tiles per metric */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            {METRIC_ORDER.map((metric) => {
              const m = metricsByName.get(metric);
              if (!m) return <KpiTile key={metric} label={metric} value="-" />;
              return (
                <KpiTile
                  key={metric}
                  label={metric}
                  value={fmtValue(metric, m.p75)}
                  current={m.p75}
                  series={sparkForMetric(report, metric)}
                  higherIsBetter={false}
                  // PRZEDZIAŁ OCENY ZE ŹRÓDŁEM: „good" według web.dev, na
                  // 75. percentylu - dokładnie tym, który pokazuje kafelek.
                  band={{ min: 0, max: VITAL_THRESHOLDS[metric][0] }}
                  bandSource={VITAL_THRESHOLD_SOURCES[metric] ?? null}
                  showScale
                  unit={vitalUnit(metric) ? ` ${vitalUnit(metric)}` : ""}
                  lang={chartLang}
                />
              );
            })}
          </div>

          {/* Trends per metric */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {activeMetrics.map((metric) => (
              <ChartCard
                key={metric}
                title={t("adminAnalytics.vitals.trendTitle", { metric })}
                subtitle={t("adminAnalytics.vitals.trendSubtitle")}
                config={trendConfig(metric)}
                height={260}
                csv={trendCsv(metric)}
                onDataClick={buildTrendClick(metric)}
                footer={t("adminAnalytics.vitals.thresholdFooter", {
                  good: fmtValue(metric, VITAL_THRESHOLDS[metric][0]),
                  poor: fmtValue(metric, VITAL_THRESHOLDS[metric][1]),
                })}
              />
            ))}
          </div>

          {/* Rating stack + overall */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <ChartCard
              title={t("adminAnalytics.vitals.ratingsPerMetric")}
              subtitle={t("adminAnalytics.vitals.ratingsSubtitle")}
              config={ratingStackConfig}
              height={280}
              className="xl:col-span-2"
              csv={ratingStackCsv}
              onDataClick={ratingStackClick}
            />
            <ChartCard
              title={t("adminAnalytics.vitals.ratingOverall")}
              subtitle={t("adminAnalytics.vitals.ratingOverallSubtitle")}
              config={overallDonutConfig}
              height={280}
              csv={overallCsv}
            />
          </div>

          {/* Path treemap */}
          <ChartCard
            title={t("adminAnalytics.vitals.pathsBySamples")}
            subtitle={t("adminAnalytics.vitals.pathsSubtitle")}
            config={pathScatterConfig}
            height={340}
            csv={pathsCsv}
            onDataClick={pathScatterClick}
          />

          {/* Interpretacja + rekomendacje - priorytetyzowana lista działań
              per metryka i per ścieżka, zbudowana z tego samego raportu. */}
          <VitalsRecommendations report={report} />
        </>
      )}
    </div>
  );
}
