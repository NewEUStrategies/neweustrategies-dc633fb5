import { RestoreDefaultsButton } from "@/components/admin/atoms/RestoreDefaultsButton";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { RotateCcw, Plus, Trash2, AlertCircle } from "lucide-react";
import {
  DEFAULT_GREETINGS,
  pickGreeting,
  type GreetingsDictionary,
  type Lang,
  type NameEntry,
  type TimeBucket,
} from "@/lib/greetings/greetings";

export const Route = createFileRoute("/admin/greetings")({
  head: () =>
    adminPageHead("Powitania", "Teksty powitań według pory dnia w języku polskim i angielskim."),
  component: GreetingsAdmin,
});

const BUCKETS: TimeBucket[] = [
  "night",
  "earlyMorning",
  "morning",
  "noon",
  "afternoon",
  "evening",
  "lateEvening",
];

const BUCKET_HOURS: Record<TimeBucket, string> = {
  night: "00:00 - 04:59",
  earlyMorning: "05:00 - 07:59",
  morning: "08:00 - 10:59",
  noon: "11:00 - 13:59",
  afternoon: "14:00 - 16:59",
  evening: "17:00 - 20:59",
  lateEvening: "21:00 - 23:59",
};

function cloneDefaults(): GreetingsDictionary {
  return JSON.parse(JSON.stringify(DEFAULT_GREETINGS)) as GreetingsDictionary;
}

/** Wpisy, które coś mówią - same spacje nie są powitaniem. */
const usableGreetings = (items: readonly string[] | undefined): string[] =>
  (items ?? []).map((s) => s.trim()).filter(Boolean);

/** Próbka podglądu: słownik imion podaje wołacz, więc podgląd też go pokazuje. */
const SAMPLE_ENTRY_PL: NameEntry = {
  name: "Anna",
  name_normalized: "anna",
  gender: "female",
  vocative_pl: "Anno",
  vocative_en: null,
};

type ValidationIssue = { lang: Lang; bucket: TimeBucket; reason: "empty" | "missing-name" };

function validateDict(dict: GreetingsDictionary): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const l of ["pl", "en"] as const) {
    for (const b of BUCKETS) {
      const items = usableGreetings(dict[l][b]);
      if (items.length === 0) {
        issues.push({ lang: l, bucket: b, reason: "empty" });
        continue;
      }
      if (!items.some((s) => s.includes("{name}"))) {
        issues.push({ lang: l, bucket: b, reason: "missing-name" });
      }
    }
  }
  return issues;
}

function GreetingsAdmin() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const uiLang: Lang = (i18n.language ?? "pl").startsWith("en") ? "en" : "pl";
  const isPL = uiLang === "pl";
  const [dict, setDict] = useState<GreetingsDictionary>(cloneDefaults());
  const [busy, setBusy] = useState(false);
  const canWrite = useCanSaveSettings("admin");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [lang, setLang] = useState<Lang>(uiLang);

  useEffect(() => {
    let active = true;
    void supabase
      .from("site_settings")
      .select("value")
      .eq("key", "greetings")
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        // Bez tej gałęzi odmowa odczytu otwierała formularz na wartościach
        // domyślnych, a „Zapisz” nadpisywał nimi prawdziwy słownik.
        setLoadError(error ? error.message : null);
        if (error) return;
        if (data?.value) {
          const base = cloneDefaults();
          const raw = data.value as Partial<GreetingsDictionary>;
          for (const l of ["pl", "en"] as const) {
            const langObj = raw[l];
            if (!langObj) continue;
            for (const b of BUCKETS) {
              const arr = langObj[b];
              if (Array.isArray(arr)) base[l][b] = arr.filter((x) => typeof x === "string");
            }
          }
          setDict(base);
        }
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const issues = useMemo(() => validateDict(dict), [dict]);
  const canSave = issues.filter((i) => i.reason === "empty").length === 0;

  const save = async () => {
    const emptyIssues = issues.filter((i) => i.reason === "empty");
    if (emptyIssues.length > 0) {
      toast.error(
        isPL
          ? `Nie można zapisać: brakuje powitań w ${emptyIssues.length} sekcjach (wymagane zarówno PL i EN).`
          : `Cannot save: ${emptyIssues.length} sections have no greetings (both PL and EN required).`,
      );
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("site_settings")
      .upsert({ key: "greetings", value: dict as never }, { onConflict: "tenant_id,key" });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t("admin.saved"));
    // Strona czyta powitania z ustawień publicznych trzymanych 5 minut w cache.
    void qc.invalidateQueries({ queryKey: ["site_settings_public"] });
  };

  const resetBucket = (b: TimeBucket) => {
    setDict((d) => ({
      ...d,
      [lang]: { ...d[lang], [b]: [...DEFAULT_GREETINGS[lang][b]] },
    }));
  };

  const resetAll = () => setDict(cloneDefaults());

  const updateItem = (b: TimeBucket, i: number, value: string) => {
    setDict((d) => {
      const arr = [...d[lang][b]];
      arr[i] = value;
      return { ...d, [lang]: { ...d[lang], [b]: arr } };
    });
  };
  const removeItem = (b: TimeBucket, i: number) => {
    setDict((d) => {
      const arr = d[lang][b].filter((_, idx) => idx !== i);
      return { ...d, [lang]: { ...d[lang], [b]: arr } };
    });
  };
  const addItem = (b: TimeBucket) => {
    setDict((d) => ({
      ...d,
      [lang]: {
        ...d[lang],
        [b]: [...d[lang][b], lang === "pl" ? "Witaj, {name}" : "Welcome, {name}"],
      },
    }));
  };

  const preview = useMemo(() => {
    const now = new Date();
    return BUCKETS.map((b) => {
      const testDate = new Date(now);
      const hour = {
        night: 2,
        earlyMorning: 6,
        morning: 9,
        noon: 12,
        afternoon: 15,
        evening: 19,
        lateEvening: 22,
      }[b];
      testDate.setHours(hour, 0, 0, 0);
      return {
        bucket: b,
        sample: pickGreeting({
          lang,
          firstName: isPL ? "Anna" : "Alex",
          entry: isPL ? SAMPLE_ENTRY_PL : null,
          seed: `preview-${b}`,
          now: testDate,
          overrides: dict,
        }),
      };
    });
  }, [dict, lang, isPL]);

  const title = isPL ? "Powitania" : "Greetings";
  const subtitle = isPL
    ? "Teksty powitań w panelu i widgetach, osobno dla każdej pory dnia."
    : "Greeting texts shown in the app and widgets, set for each time of day.";

  if (!loaded) {
    return (
      <>
        <AdminPageHeader title={title} description={subtitle} />
        {loadError ? (
          <AdminLoadError
            message={loadError}
            onRetry={() => {
              setLoadError(null);
              setAttempt((n) => n + 1);
            }}
          />
        ) : (
          <p role="status" className="text-muted-foreground">
            {t("admin.loading")}
          </p>
        )}
      </>
    );
  }

  // Count issues per lang for tab badges
  const emptyPerLang = { pl: 0, en: 0 } as Record<Lang, number>;
  for (const i of issues) if (i.reason === "empty") emptyPerLang[i.lang]++;

  return (
    <>
      <AdminPageHeader
        title={title}
        description={subtitle}
        actions={
          <>
            <RestoreDefaultsButton
              onRestore={resetAll}
              label={isPL ? "Przywróć domyślne" : "Reset to defaults"}
            />
            <Button onClick={save} disabled={busy || !canSave || !canWrite}>
              {busy ? (isPL ? "Zapisywanie…" : "Saving…") : isPL ? "Zapisz" : "Save"}
            </Button>
          </>
        }
      />

      {!canSave && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <p className="m-0">
            {isPL
              ? "Zapis zablokowany: każda pora dnia wymaga co najmniej jednego powitania po polsku i po angielsku."
              : "Saving is blocked: every time of day needs at least one greeting in Polish and in English."}
          </p>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Tabs value={lang} onValueChange={(v) => setLang(v as Lang)}>
          <TabsList className="w-auto">
            <TabsTrigger value="pl" className="gap-1.5">
              Polski (PL)
              {emptyPerLang.pl > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/15 px-1 text-[10px] leading-none text-destructive">
                  {emptyPerLang.pl}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="en" className="gap-1.5">
              English (EN)
              {emptyPerLang.en > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/15 px-1 text-[10px] leading-none text-destructive">
                  {emptyPerLang.en}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          {(["pl", "en"] as const).map((l) => (
            <TabsContent key={l} value={l} className="mt-3 space-y-3">
              {BUCKETS.map((b) => {
                const items = dict[l][b];
                const bucketEmpty = usableGreetings(items).length === 0;
                return (
                  <section
                    key={b}
                    aria-label={BUCKET_LABEL[l][b]}
                    className={`rounded-md border bg-card p-3 ${bucketEmpty ? "border-destructive/50" : "border-border"}`}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h2 className="m-0 text-[14px]!">{BUCKET_LABEL[l][b]}</h2>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {BUCKET_HOURS[b]}
                        </span>
                        {bucketEmpty && (
                          <span className="text-[11px] text-destructive">
                            {l === "pl" ? "wymagane" : "required"}
                          </span>
                        )}
                      </div>
                      <Button type="button" variant="ghost" onClick={() => resetBucket(b)}>
                        <RotateCcw aria-hidden="true" />
                        {l === "pl" ? "Domyślne" : "Default"}
                      </Button>
                    </div>

                    {lang === l && (
                      <div className="space-y-2">
                        {items.map((val, i) => {
                          const hasName = val.includes("{name}");
                          return (
                            <div key={i} className="flex items-center gap-2">
                              <span
                                className="w-5 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground"
                                aria-hidden="true"
                              >
                                {i + 1}.
                              </span>
                              <Input
                                value={val}
                                onChange={(e) => updateItem(b, i, e.target.value)}
                                placeholder={
                                  l === "pl"
                                    ? "np. Dzień dobry, {name}!"
                                    : "e.g. Good morning, {name}!"
                                }
                                aria-label={`${BUCKET_LABEL[l][b]} ${i + 1}`}
                                title={
                                  hasName
                                    ? undefined
                                    : l === "pl"
                                      ? "Powitanie nie zawiera {name}, więc pokaże się bez imienia"
                                      : "This greeting has no {name}, so it shows without the first name"
                                }
                                className={hasName ? undefined : "border-brand/60"}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="shrink-0 text-destructive"
                                title={l === "pl" ? "Usuń" : "Remove"}
                                onClick={() => removeItem(b, i)}
                                aria-label={l === "pl" ? "Usuń" : "Remove"}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </div>
                          );
                        })}
                        <Button type="button" variant="outline" onClick={() => addItem(b)}>
                          <Plus aria-hidden="true" />
                          {l === "pl" ? "Dodaj powitanie" : "Add greeting"}
                        </Button>
                      </div>
                    )}
                  </section>
                );
              })}
            </TabsContent>
          ))}
        </Tabs>

        <aside className="space-y-4">
          <section className="rounded-md border border-border bg-card p-3">
            <h2 className="m-0 mb-2 text-[14px]!">
              {isPL ? "Podgląd na przykładowym imieniu" : "Preview with a sample name"}
            </h2>
            <ul className="space-y-1.5">
              {preview.map((p) => (
                <li key={p.bucket} className="flex items-baseline gap-3">
                  <span className="w-28 shrink-0 text-xs text-muted-foreground">
                    {BUCKET_LABEL[lang][p.bucket]}
                  </span>
                  <span className="text-foreground">{p.sample}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-md border border-border bg-card p-3">
            <h2 className="m-0 mb-2 text-[14px]!">
              {isPL ? "Zasady zapisu powitań" : "How to write greetings"}
            </h2>
            <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
              <li>
                <code className="rounded bg-muted px-1 text-foreground">{"{name}"}</code>{" "}
                {isPL ? "zamienia się na imię użytkownika," : "is replaced with the first name,"}{" "}
                {isPL ? "np." : "e.g."}{" "}
                <code className="rounded bg-muted px-1 text-foreground">
                  {isPL ? "Dzień dobry, {name}!" : "Good morning, {name}!"}
                </code>
              </li>
              <li>
                {isPL
                  ? "W polskich powitaniach imię stoi w wołaczu (Anna → Anno, Piotr → Piotrze). Formę dobiera słownik imion."
                  : "Polish greetings use the vocative (Anna → Anno, Piotr → Piotrze), taken from the name dictionary."}
              </li>
              <li>
                {isPL
                  ? "Każda pora dnia potrzebuje co najmniej jednego powitania w obu językach."
                  : "Every time of day needs at least one greeting in both languages."}
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}

const BUCKET_LABEL: Record<Lang, Record<TimeBucket, string>> = {
  pl: {
    night: "Noc",
    earlyMorning: "Wczesny poranek",
    morning: "Poranek",
    noon: "Południe",
    afternoon: "Popołudnie",
    evening: "Wieczór",
    lateEvening: "Późny wieczór",
  },
  en: {
    night: "Night",
    earlyMorning: "Early morning",
    morning: "Morning",
    noon: "Noon",
    afternoon: "Afternoon",
    evening: "Evening",
    lateEvening: "Late evening",
  },
};
