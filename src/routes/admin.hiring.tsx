// Admin "Oferty pracy": pełne zarządzanie treścią strony /zatrudniamy.
// Zakładka "Oferty" to CRUD tabeli `career_roles` (dwujęzycznie PL/EN, punkty
// obowiązków i wymagań jako listy), zakładka "Sekcje" steruje widocznością
// i nagłówkami sekcji strony (`career_page_sections`).
// Zgłoszenia kandydatów są osobno, w /admin/careers.
import { confirmDialog } from "@/lib/appDialogs";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Download, Eye, EyeOff, Inbox, Plus, Save, Trash2 } from "lucide-react";

import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
import { HiringField as Field } from "@/components/admin/hiring/HiringField";
import { HiringRetentionForm } from "@/components/admin/hiring/HiringRetentionForm";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n as ensureCareersI18n } from "@/lib/i18n-careers";
import { useCurrentTenantId } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  CAREER_DEPARTMENTS,
  CAREER_SENIORITIES,
  type CareerDepartmentId,
  type CareerEngagement,
  type CareerSeniority,
} from "@/lib/careers/roles";
import {
  CAREER_SECTION_KEYS,
  careerRolesQueryOptions,
  type CareerLocation,
  type CareerRoleRow,
  type CareerSectionRow,
} from "@/lib/careers/catalog";
import { RECRUITMENT_RETENTION_DEFAULT_DAYS } from "@/lib/careers/recruitmentConsent";
import { careerSectionsAdminQueryOptions, fallbackRoleRows } from "@/lib/careers/catalogAdmin";

export const Route = createFileRoute("/admin/hiring")({
  head: () =>
    adminPageHead(
      "Oferty pracy",
      "Treść strony /zatrudniamy: oferty, sekcje i okres przechowywania zgłoszeń.",
    ),
  component: AdminHiringPage,
});

const ENGAGEMENTS = [
  "full_time",
  "part_time",
  "contract",
  "internship",
] as const satisfies readonly CareerEngagement[];

const LOCATIONS = [
  "remote",
  "hybrid",
  "warsaw",
  "brussels",
] as const satisfies readonly CareerLocation[];

interface HiringDict {
  title: string;
  subtitle: string;
  tabs: { roles: string; sections: string; retention: string };
  inbox: string;
  add: string;
  importI18n: string;
  imported: string;
  save: string;
  saved: string;
  remove: string;
  removed: string;
  confirmRemove: string;
  confirmImport: string;
  slugRequired: string;
  tenantMissing: string;
  loading: string;
  rolesError: string;
  sectionsError: string;
  settingsError: string;
  queueError: string;
  back: string;
  empty: string;
  pickOne: string;
  published: string;
  draft: string;
  slug: string;
  order: string;
  department: string;
  engagement: string;
  seniority: string;
  location: string;
  titlePl: string;
  titleEn: string;
  summaryPl: string;
  summaryEn: string;
  respPl: string;
  respEn: string;
  reqPl: string;
  reqEn: string;
  listHint: string;
  sectionVisible: string;
  sectionTitlePl: string;
  sectionTitleEn: string;
  sectionSubtitlePl: string;
  sectionSubtitleEn: string;
  sectionNames: Record<string, string>;
  sectionHint: string;
  newRole: string;
  retentionHint: string;
  retentionAdminOnly: string;
  retentionDays: string;
  retentionDaysHint: string;
  graceHours: string;
  graceHoursHint: string;
  queueTitle: string;
  queueEmpty: string;
  queuePending: string;
}

const PL: HiringDict = {
  title: "Oferty pracy",
  subtitle: "Treść strony „Dołącz do zespołu” (/zatrudniamy): oferty i sekcje.",
  tabs: { roles: "Oferty", sections: "Sekcje strony", retention: "Retencja CV" },
  inbox: "Zgłoszenia kandydatów",
  add: "Nowa oferta",
  importI18n: "Importuj wbudowane oferty",
  imported: "Zaimportowano wbudowane oferty.",
  save: "Zapisz",
  saved: "Zapisano.",
  remove: "Usuń",
  removed: "Usunięto ofertę.",
  confirmRemove: "Usunąć tę ofertę na stałe?",
  confirmImport:
    "Import nadpisze i opublikuje oferty o tych samych identyfikatorach co w katalogu wbudowanym. Kontynuować?",
  slugRequired: "Podaj tytuł oferty albo identyfikator.",
  tenantMissing: "Nie ustalono organizacji Twojego konta. Odśwież stronę i spróbuj ponownie.",
  loading: "Ładowanie…",
  rolesError: "Nie udało się wczytać ofert.",
  sectionsError: "Nie udało się wczytać sekcji strony.",
  settingsError: "Nie udało się wczytać ustawień retencji.",
  queueError: "Nie udało się sprawdzić kolejki.",
  back: "Wróć do listy",
  empty: "Brak ofert w bazie - strona pokazuje katalog wbudowany.",
  pickOne: "Wybierz ofertę z listy albo dodaj nową.",
  published: "Opublikowana",
  draft: "Szkic",
  slug: "Identyfikator (slug)",
  order: "Kolejność",
  department: "Dział",
  engagement: "Wymiar",
  seniority: "Poziom",
  location: "Lokalizacja",
  titlePl: "Tytuł (PL)",
  titleEn: "Tytuł (EN)",
  summaryPl: "Opis (PL)",
  summaryEn: "Opis (EN)",
  respPl: "Zakres obowiązków (PL)",
  respEn: "Zakres obowiązków (EN)",
  reqPl: "Wymagania (PL)",
  reqEn: "Wymagania (EN)",
  listHint: "Jeden punkt w każdej linii.",
  sectionVisible: "Widoczna",
  sectionTitlePl: "Nagłówek (PL)",
  sectionTitleEn: "Nagłówek (EN)",
  sectionSubtitlePl: "Podtytuł (PL)",
  sectionSubtitleEn: "Podtytuł (EN)",
  sectionHint: "Puste pole oznacza tekst domyślny.",
  sectionNames: {
    hero: "Otwarcie strony",
    values: "Wartości",
    benefits: "Co oferujemy",
    roles: "Lista ofert",
    process: "Proces rekrutacji",
    form: "Formularz zgłoszenia",
    closing: "Zakończenie strony",
  },
  newRole: "Nowa oferta",
  retentionHint:
    "Zgłoszenia i pliki CV to dane osobowe kandydatów. Codzienne zadanie usuwa plik bez zgłoszenia (porzucony kreator), a gdy proces jest domknięty dłużej niż poniższy okres i kandydat nie ma ważnej zgody na przyszłe rekrutacje - anonimizuje CAŁE zgłoszenie (plik i link do CV, dane kontaktowe, wiadomość, notatki, kontakt CRM istniejący tylko z powodu rekrutacji). Otwarty proces nie traci danych bez względu na wiek - panel oznacza go do przeglądu po 90 dniach bez zmiany etapu. Kandydat dostaje wiadomości o zamknięciu procesu i o przedłużeniu zgody automatycznie.",
  retentionAdminOnly: "Te ustawienia może zmienić tylko administrator.",
  retentionDays: "Okres przechowywania zgłoszenia po zamknięciu procesu (dni)",
  retentionDaysHint:
    "Stały: 365 dni (12 miesięcy) od zmiany etapu na zatrudniony / odrzucony / wycofane, dla całego zgłoszenia. To okres podany kandydatom w klauzuli informacyjnej i wiadomościach - zmiana wymaga nowej wersji klauzuli i migracji bazy, nie edycji w panelu.",
  graceHours: "Okno łaski dla pliku bez zgłoszenia (godziny)",
  graceHoursHint:
    "Plik trafia do magazynu przy wyborze, przed wysyłką formularza - to okno chroni kandydata, który wypełnia kreator dłużej. 1-720.",
  queueTitle: "Kolejka usunięć",
  queueEmpty: "Kolejka pusta.",
  queuePending: "Pozycje czekające na usunięcie z magazynu:",
};

const EN: HiringDict = {
  title: "Job offers",
  subtitle: "Content of the “Join the team” page (/zatrudniamy): offers and sections.",
  tabs: { roles: "Offers", sections: "Page sections", retention: "CV retention" },
  inbox: "Applications",
  add: "New offer",
  importI18n: "Import built-in offers",
  imported: "Built-in offers imported.",
  save: "Save",
  saved: "Saved.",
  remove: "Delete",
  removed: "Offer deleted.",
  confirmRemove: "Delete this offer permanently?",
  confirmImport:
    "The import overwrites and publishes offers that share an identifier with the built-in catalogue. Continue?",
  slugRequired: "Enter an offer title or an identifier.",
  tenantMissing: "Your account has no organization resolved. Reload the page and try again.",
  loading: "Loading…",
  rolesError: "Could not load the offers.",
  sectionsError: "Could not load the page sections.",
  settingsError: "Could not load the retention settings.",
  queueError: "Could not check the queue.",
  back: "Back to the list",
  empty: "No offers in the database - the page shows the built-in catalogue.",
  pickOne: "Pick an offer from the list or add a new one.",
  published: "Published",
  draft: "Draft",
  slug: "Identifier (slug)",
  order: "Order",
  department: "Department",
  engagement: "Engagement",
  seniority: "Seniority",
  location: "Location",
  titlePl: "Title (PL)",
  titleEn: "Title (EN)",
  summaryPl: "Summary (PL)",
  summaryEn: "Summary (EN)",
  respPl: "Responsibilities (PL)",
  respEn: "Responsibilities (EN)",
  reqPl: "Requirements (PL)",
  reqEn: "Requirements (EN)",
  listHint: "One bullet per line.",
  sectionVisible: "Visible",
  sectionTitlePl: "Heading (PL)",
  sectionTitleEn: "Heading (EN)",
  sectionSubtitlePl: "Subtitle (PL)",
  sectionSubtitleEn: "Subtitle (EN)",
  sectionHint: "An empty field means the default copy.",
  sectionNames: {
    hero: "Page opening",
    values: "Values",
    benefits: "What we offer",
    roles: "Offer list",
    process: "Hiring process",
    form: "Application form",
    closing: "Page closing",
  },
  newRole: "New offer",
  retentionHint:
    "Applications and CV files are candidate personal data. A scheduled job removes a file with no application (abandoned form) and, when a process has been closed for longer than the window below and the candidate has no valid consent to future recruitment, anonymises the WHOLE application (CV file and link, contact details, message, notes, a CRM contact that exists only because of the application). An open process never loses data, however old - the panel flags it for review after 90 days without a stage change. Candidates automatically receive messages about the process closing and about extending their consent.",
  retentionAdminOnly: "Only an administrator can change these settings.",
  retentionDays: "Application retention after the process closes (days)",
  retentionDaysHint:
    "Fixed: 365 days (12 months) from the move to hired / rejected / withdrawn, for the whole application. This is the period stated to candidates in the information notice and messages - changing it requires a new notice version and a database migration, not an edit in the panel.",
  graceHours: "Grace window for a file with no application (hours)",
  graceHoursHint:
    "The file reaches storage on pick, before the form is submitted - this window protects a candidate who fills the form slowly. 1-720.",
  queueTitle: "Deletion queue",
  queueEmpty: "Queue is empty.",
  queuePending: "Entries awaiting removal from storage:",
};

type RoleDraft = Omit<CareerRoleRow, "id"> & { id: string | null };

function emptyDraft(order: number): RoleDraft {
  return {
    id: null,
    slug: "",
    department: "analysis",
    engagement: "full_time",
    seniority: "mid",
    location: "hybrid",
    sort_order: order,
    is_published: false,
    title_pl: "",
    title_en: "",
    summary_pl: "",
    summary_en: "",
    responsibilities_pl: [],
    responsibilities_en: [],
    requirements_pl: [],
    requirements_en: [],
  };
}

const toText = (list: readonly string[]) => list.join("\n");
const toList = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * Lista punktów edytowana jako tekst, jeden punkt w linii. Pole trzyma WŁASNY
 * tekst, bo `toList` pomija puste linie: przepuszczony przez nią Enter znikał
 * z pola i następnego punktu nie dało się zacząć z klawiatury.
 */
function BulletsField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: readonly string[];
  onChange: (value: string[]) => void;
}) {
  const [text, setText] = useState(() => toText(value));
  const shown = toText(toList(text)) === toText(value) ? text : toText(value);
  return (
    <Field label={label}>
      <Textarea
        rows={6}
        value={shown}
        onChange={(event) => {
          setText(event.target.value);
          onChange(toList(event.target.value));
        }}
      />
    </Field>
  );
}

function Select<T extends string>({
  value,
  options,
  onChange,
  labelFor,
}: {
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  labelFor: (value: T) => string;
}) {
  return (
    <AdminSelect
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className="w-full rounded-md border border-border bg-background px-2 text-sm"
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {labelFor(option)}
        </option>
      ))}
    </AdminSelect>
  );
}

function AdminHiringPage() {
  // Słownik `careers.*` rejestruje się przy ewaluacji modułu i mieszka w chunku
  // trasy publicznej - w chunku admina go NIE MA. Bez tego `getFixedT` zwracał
  // surowe klucze, a "Importuj wbudowane oferty" zapisywał do bazy tytuły w
  // postaci "careers.roles.<id>.title", które trafiały na stronę /zatrudniamy.
  ensureCareersI18n();
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.startsWith("en");
  const L = isEn ? EN : PL;
  const offerName = (row: Pick<CareerRoleRow, "title_pl" | "title_en" | "slug">) =>
    (isEn && row.title_en) || row.title_pl || row.slug;
  const qc = useQueryClient();
  // `career_roles` / `career_page_sections` są od migracji 20260814100000
  // scope'owane po najemcy. Kolumna ma DEFAULT `public_tenant_id()`, ale ON
  // CONFLICT (tenant_id, slug) wymaga wartości JAWNIE w payloadzie, a jawny
  // tenant to też druga bramka obok RLS (defense in depth, jak w lib/tenant).
  const tenantId = useCurrentTenantId();
  const [tab, setTab] = useState("roles");
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<RoleDraft | null>(null);

  const rolesQuery = useQuery(careerRolesQueryOptions(true));
  // Panel czyta TABELĘ (widok publiczny tnie nagłówki sekcji ukrytych do NULL,
  // a to właśnie one są tu przedmiotem edycji) - patrz 20260817230000.
  const sectionsQuery = useQuery(careerSectionsAdminQueryOptions());
  const rows = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);

  useEffect(() => {
    if (!selected) return;
    const row = rows.find((item) => item.id === selected);
    if (row) setDraft({ ...row });
  }, [selected, rows]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["career-roles"] });
    void qc.invalidateQueries({ queryKey: ["career-page-sections"] });
  };

  const saveRole = useMutation({
    mutationFn: async (value: RoleDraft) => {
      const slug = value.slug.trim() || slugify(value.title_pl || value.title_en);
      if (!slug) throw new Error(L.slugRequired);
      const payload = {
        slug,
        department: value.department,
        engagement: value.engagement,
        seniority: value.seniority,
        location: value.location,
        sort_order: value.sort_order,
        is_published: value.is_published,
        title_pl: value.title_pl.trim(),
        title_en: value.title_en.trim(),
        summary_pl: value.summary_pl.trim(),
        summary_en: value.summary_en.trim(),
        responsibilities_pl: value.responsibilities_pl,
        responsibilities_en: value.responsibilities_en,
        requirements_pl: value.requirements_pl,
        requirements_en: value.requirements_en,
      };
      if (value.id) {
        const { error } = await supabase.from("career_roles").update(payload).eq("id", value.id);
        if (error) throw new Error(error.message);
        return value.id;
      }
      if (!tenantId) throw new Error(L.tenantMissing);
      const { data, error } = await supabase
        .from("career_roles")
        .insert({ ...payload, tenant_id: tenantId })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return data.id;
    },
    onSuccess: (id) => {
      toast.success(L.saved);
      setSelected(id);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const removeRole = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("career_roles").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(L.removed);
      setSelected(null);
      setDraft(null);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const importBuiltIn = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error(L.tenantMissing);
      const tEn = i18n.getFixedT("en");
      const tPl = i18n.getFixedT("pl");
      // Unikalność slugu jest teraz PARĄ (tenant_id, slug) - `onConflict: "slug"`
      // celowałby w indeks, którego już nie ma, i import wywracałby się na
      // każdym powtórnym uruchomieniu.
      const payload = fallbackRoleRows(tPl, tEn).map((row) => ({ ...row, tenant_id: tenantId }));
      const { error } = await supabase
        .from("career_roles")
        .upsert(payload, { onConflict: "tenant_id,slug" });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(L.imported);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveSection = useMutation({
    mutationFn: async (row: CareerSectionRow) => {
      if (!tenantId) throw new Error(L.tenantMissing);
      // UPSERT, nie UPDATE: seed sekcji dostał tylko najemca domyślny, więc u
      // każdego innego `update().eq("key")` nie trafiał w żaden wiersz i zapis
      // cicho nic nie robił. Klucz główny to teraz (tenant_id, key).
      const { error } = await supabase.from("career_page_sections").upsert(
        {
          tenant_id: tenantId,
          key: row.key,
          is_visible: row.is_visible,
          sort_order: row.sort_order,
          title_pl: row.title_pl,
          title_en: row.title_en,
          subtitle_pl: row.subtitle_pl,
          subtitle_en: row.subtitle_en,
        },
        { onConflict: "tenant_id,key" },
      );
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(L.saved);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <>
      <AdminPageHeader
        title={L.title}
        description={L.subtitle}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/careers">
              <Inbox />
              {L.inbox}
            </Link>
          </Button>
        }
      />

      {/* Zakładki sterowane: niezapisany szkic oferty trzyma trasa, więc przejście
          na retencję i powrót go nie gubi. */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          {(["roles", "sections", "retention"] as const).map((key) => (
            <TabsTrigger key={key} value={key}>
              {L.tabs[key]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="roles" className="mt-0">
          <div className="grid gap-3 md:grid-cols-[320px_minmax(0,1fr)]">
            <aside
              className={cn(
                "flex-col overflow-hidden rounded-md border border-border bg-card md:flex",
                draft ? "hidden" : "flex",
              )}
            >
              <div className="flex items-center gap-1.5 border-b border-border p-2">
                <Button
                  size="sm"
                  variant={draft ? "outline" : "default"}
                  className="flex-1"
                  onClick={() => {
                    setSelected(null);
                    setDraft(emptyDraft(rows.length * 10));
                  }}
                >
                  <Plus />
                  {L.add}
                </Button>
                {rows.length > 0 ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={importBuiltIn.isPending}
                    onClick={async () => {
                      // Import zastępuje ręczne edycje wierszy o tych samych slugach.
                      if (
                        await confirmDialog({ title: L.confirmImport, confirmLabel: L.importI18n })
                      )
                        importBuiltIn.mutate();
                    }}
                    aria-label={L.importI18n}
                    title={L.importI18n}
                  >
                    <Download />
                  </Button>
                ) : null}
              </div>
              <ul className="m-0 max-h-[70vh] list-none divide-y divide-border overflow-y-auto p-0">
                {rolesQuery.isPending ? (
                  <li className="p-3 text-xs text-muted-foreground">{L.loading}</li>
                ) : rolesQuery.isError ? (
                  <li>
                    <AdminLoadError
                      className="p-3 text-xs"
                      message={L.rolesError}
                      retrying={rolesQuery.isFetching}
                      onRetry={() => void rolesQuery.refetch()}
                    />
                  </li>
                ) : rows.length === 0 ? (
                  <li className="space-y-2 p-3 text-xs text-muted-foreground">
                    <p className="m-0">{L.empty}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={importBuiltIn.isPending}
                      onClick={() => importBuiltIn.mutate()}
                    >
                      <Download />
                      {L.importI18n}
                    </Button>
                  </li>
                ) : (
                  rows.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(row.id)}
                        aria-current={selected === row.id ? "true" : undefined}
                        className={cn(
                          "flex w-full items-start gap-2 p-3 text-left text-sm hover:bg-muted",
                          selected === row.id && "bg-muted",
                        )}
                      >
                        {row.is_published ? (
                          <Eye
                            role="img"
                            aria-label={L.published}
                            className="mt-0.5 size-4 shrink-0 text-brand"
                          />
                        ) : (
                          <EyeOff
                            role="img"
                            aria-label={L.draft}
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{offerName(row)}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {t(`careers.departments.${row.department}`)} · {row.slug}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </aside>

            <section
              className={cn(
                "min-w-0 rounded-md border border-border bg-card p-4",
                !draft && "hidden md:block",
              )}
            >
              {!draft ? (
                <p className="m-0 text-sm text-muted-foreground">{L.pickOne}</p>
              ) : (
                <form
                  className="space-y-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveRole.mutate(draft);
                  }}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="-ml-2 md:hidden"
                    onClick={() => {
                      setSelected(null);
                      setDraft(null);
                    }}
                  >
                    <ArrowLeft />
                    {L.back}
                  </Button>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="m-0 min-w-0 break-words text-base font-semibold">
                      {draft.id ? offerName(draft) : L.newRole}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex min-h-(--form-field-height) items-center gap-2 text-sm">
                        <Switch
                          checked={draft.is_published}
                          onCheckedChange={(checked) =>
                            setDraft({ ...draft, is_published: checked })
                          }
                        />
                        {draft.is_published ? L.published : L.draft}
                      </label>
                      {draft.id ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="hover:text-destructive"
                          aria-label={L.remove}
                          title={L.remove}
                          onClick={async () => {
                            if (
                              draft.id &&
                              (await confirmDialog({
                                title: L.confirmRemove,
                                destructive: true,
                                confirmLabel: L.remove,
                              }))
                            ) {
                              removeRole.mutate(draft.id);
                            }
                          }}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                      <Button
                        type="submit"
                        size="sm"

                        disabled={saveRole.isPending}
                      >
                        <Save />
                        {L.save}
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label={L.slug}>
                      <Input
                        value={draft.slug}
                        placeholder={slugify(draft.title_pl || draft.title_en)}
                        onChange={(event) => setDraft({ ...draft, slug: event.target.value })}
                      />
                    </Field>
                    <Field label={L.order}>
                      <Input
                        type="number"
                        value={draft.sort_order}
                        onChange={(event) =>
                          setDraft({ ...draft, sort_order: Number(event.target.value) || 0 })
                        }
                      />
                    </Field>
                    <Field label={L.department}>
                      <Select<CareerDepartmentId>
                        value={draft.department}
                        options={CAREER_DEPARTMENTS}
                        onChange={(value) => setDraft({ ...draft, department: value })}
                        labelFor={(value) => t(`careers.departments.${value}`)}
                      />
                    </Field>
                    <Field label={L.engagement}>
                      <Select<CareerEngagement>
                        value={draft.engagement}
                        options={ENGAGEMENTS}
                        onChange={(value) => setDraft({ ...draft, engagement: value })}
                        labelFor={(value) => t(`careers.engagement.${value}`)}
                      />
                    </Field>
                    <Field label={L.seniority}>
                      <Select<CareerSeniority>
                        value={draft.seniority}
                        options={CAREER_SENIORITIES}
                        onChange={(value) => setDraft({ ...draft, seniority: value })}
                        labelFor={(value) => t(`careers.seniority.${value}`)}
                      />
                    </Field>
                    <Field label={L.location}>
                      <Select<CareerLocation>
                        value={draft.location}
                        options={LOCATIONS}
                        onChange={(value) => setDraft({ ...draft, location: value })}
                        labelFor={(value) => t(`careers.location.${value}`)}
                      />
                    </Field>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={L.titlePl}>
                      <Input
                        value={draft.title_pl}
                        onChange={(event) => setDraft({ ...draft, title_pl: event.target.value })}
                      />
                    </Field>
                    <Field label={L.titleEn}>
                      <Input
                        value={draft.title_en}
                        onChange={(event) => setDraft({ ...draft, title_en: event.target.value })}
                      />
                    </Field>
                    <Field label={L.summaryPl}>
                      <Textarea
                        rows={3}
                        value={draft.summary_pl}
                        onChange={(event) => setDraft({ ...draft, summary_pl: event.target.value })}
                      />
                    </Field>
                    <Field label={L.summaryEn}>
                      <Textarea
                        rows={3}
                        value={draft.summary_en}
                        onChange={(event) => setDraft({ ...draft, summary_en: event.target.value })}
                      />
                    </Field>
                  </div>

                  <p className="m-0 text-xs text-muted-foreground">{L.listHint}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <BulletsField
                      label={L.respPl}
                      value={draft.responsibilities_pl}
                      onChange={(value) => setDraft({ ...draft, responsibilities_pl: value })}
                    />
                    <BulletsField
                      label={L.respEn}
                      value={draft.responsibilities_en}
                      onChange={(value) => setDraft({ ...draft, responsibilities_en: value })}
                    />
                    <BulletsField
                      label={L.reqPl}
                      value={draft.requirements_pl}
                      onChange={(value) => setDraft({ ...draft, requirements_pl: value })}
                    />
                    <BulletsField
                      label={L.reqEn}
                      value={draft.requirements_en}
                      onChange={(value) => setDraft({ ...draft, requirements_en: value })}
                    />
                  </div>
                </form>
              )}
            </section>
          </div>
        </TabsContent>

        <TabsContent value="sections" className="mt-0">
          {sectionsQuery.isPending ? (
            <p className="m-0 text-sm text-muted-foreground">{L.loading}</p>
          ) : sectionsQuery.isError ? (
            <AdminLoadError
              className="rounded-lg border border-border bg-card p-4 text-sm"
              message={L.sectionsError}
              retrying={sectionsQuery.isFetching}
              onRetry={() => void sectionsQuery.refetch()}
            />
          ) : (
            <SectionsTab
              L={L}
              rows={sectionsQuery.data}
              onSave={(row) => saveSection.mutate(row)}
              saving={saveSection.isPending}
            />
          )}
        </TabsContent>

        <TabsContent value="retention" className="mt-0">
          <RetentionTab L={L} tenantId={tenantId} />
        </TabsContent>
      </Tabs>
    </>
  );
}

/**
 * Ustawienia retencji plików CV.
 *
 * Okres retencji jest decyzją RODO, nie techniczną - dlatego siedzi w tabeli
 * `career_settings` per najemca, a nie w stałej w kodzie. Domyślne wartości
 * (365 dni / 24 h) obowiązują, dopóki nikt ich nie nadpisze, więc job działa
 * także bez wejścia na tę zakładkę.
 */
function RetentionTab({ L, tenantId }: { L: HiringDict; tenantId: string | null }) {
  const qc = useQueryClient();
  const [hours, setHours] = useState("");

  const settings = useQuery({
    queryKey: ["admin-career-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("career_settings")
        .select("tenant_id,cv_retention_days,orphan_grace_hours")
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const queue = useQuery({
    queryKey: ["admin-career-cv-queue"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("career_cv_gc_queue")
        .select("id", { count: "exact", head: true });
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });

  useEffect(() => {
    setHours(String(settings.data?.orphan_grace_hours ?? 24));
  }, [settings.data]);
  // Okres przechowywania jest zablokowany w bazie (`CHECK (cv_retention_days
  // = 365)`, 20261123120000) - panel go pokazuje, ale nie zapisuje.
  const retentionDays = settings.data?.cv_retention_days ?? RECRUITMENT_RETENTION_DEFAULT_DAYS;

  const save = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error(L.tenantMissing);
      // UPSERT obsługuje oba przypadki: najemca, który nigdy nie ruszał
      // retencji, nie ma jeszcze wiersza i jedzie na wartościach domyślnych
      // z CHECK-ów tabeli. Okres przechowywania nie jedzie w ładunku - jest
      // stały (DEFAULT i CHECK 365).
      const { error } = await supabase.from("career_settings").upsert(
        {
          tenant_id: tenantId,
          orphan_grace_hours: Number(hours),
        },
        { onConflict: "tenant_id" },
      );
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(L.saved);
      qc.invalidateQueries({ queryKey: ["admin-career-settings"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="max-w-4xl space-y-4">
      <section className="space-y-3 rounded-md border border-border bg-card p-4">
        <p className="m-0 text-sm text-muted-foreground">{L.retentionHint}</p>
        {settings.isPending ? (
          <p className="m-0 text-sm text-muted-foreground">{L.loading}</p>
        ) : settings.isError ? (
          // Domyślne 365/24 po nieudanym odczycie wyglądałyby jak obowiązująca
          // polityka, a „Zapisz" nadpisałby nimi prawdziwe okno.
          <AdminLoadError
            className="p-0 text-sm"
            message={L.settingsError}
            retrying={settings.isFetching}
            onRetry={() => void settings.refetch()}
          />
        ) : (
          <HiringRetentionForm
            L={L}
            retentionDays={retentionDays}
            hours={hours}
            onHoursChange={setHours}
            saving={save.isPending}
            onSave={() => save.mutate()}
          />
        )}
      </section>

      <section className="rounded-md border border-border bg-card p-4">
        <h2 className="m-0 text-sm font-semibold">{L.queueTitle}</h2>
        {queue.isError ? (
          <AdminLoadError
            className="p-0 pt-2 text-sm"
            message={L.queueError}
            retrying={queue.isFetching}
            onRetry={() => void queue.refetch()}
          />
        ) : (
          <p className="m-0 mt-1 text-sm text-muted-foreground">
            {queue.isPending
              ? L.loading
              : queue.data
                ? `${L.queuePending} ${queue.data}`
                : L.queueEmpty}
          </p>
        )}
      </section>
    </div>
  );
}

const SECTION_FIELDS = [
  "is_visible",
  "title_pl",
  "title_en",
  "subtitle_pl",
  "subtitle_en",
] as const satisfies readonly (keyof CareerSectionRow)[];

const sameSection = (a: CareerSectionRow, b: CareerSectionRow | undefined): boolean =>
  b !== undefined && SECTION_FIELDS.every((field) => (a[field] ?? "") === (b[field] ?? ""));

function SectionsTab({
  L,
  rows,
  onSave,
  saving,
}: {
  L: HiringDict;
  rows: readonly CareerSectionRow[];
  onSave: (row: CareerSectionRow) => void;
  saving: boolean;
}) {
  const [local, setLocal] = useState<CareerSectionRow[]>(() => rows.map((row) => ({ ...row })));
  const baseline = useRef(rows);

  useEffect(() => {
    // Zapis jednej sekcji odświeża wszystkie: sekcje z niezapisaną zmianą
    // zostają, reszta bierze stan z bazy.
    const before = baseline.current;
    baseline.current = rows;
    setLocal((prev) =>
      rows.map((row) => {
        const edited = prev.find((item) => item.key === row.key);
        const old = before.find((item) => item.key === row.key);
        return edited && !sameSection(edited, old) ? edited : { ...row };
      }),
    );
  }, [rows]);

  const ordered = useMemo(
    () =>
      [...local].sort(
        (a, b) =>
          CAREER_SECTION_KEYS.indexOf(a.key as (typeof CAREER_SECTION_KEYS)[number]) -
          CAREER_SECTION_KEYS.indexOf(b.key as (typeof CAREER_SECTION_KEYS)[number]),
      ),
    [local],
  );

  const patch = (key: string, changes: Partial<CareerSectionRow>) =>
    setLocal((prev) => prev.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  return (
    <div className="max-w-4xl space-y-3">
      <p className="m-0 text-sm text-muted-foreground">{L.sectionHint}</p>
      {ordered.map((row) => (
        <section key={row.key} className="rounded-md border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-sm font-semibold">{L.sectionNames[row.key] ?? row.key}</h2>
            <div className="flex items-center gap-3">
              <label className="flex min-h-(--form-field-height) items-center gap-2 text-sm">
                <Switch
                  checked={row.is_visible}
                  onCheckedChange={(checked) => patch(row.key, { is_visible: checked })}
                />
                {L.sectionVisible}
              </label>
              <Button
                size="sm"
                variant={
                  sameSection(
                    row,
                    rows.find((item) => item.key === row.key),
                  )
                    ? "outline"
                    : "default"
                }
                disabled={saving}
                onClick={() => onSave(row)}
              >
                <Save />
                {L.save}
              </Button>
            </div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={L.sectionTitlePl}>
              <Input
                value={row.title_pl ?? ""}
                onChange={(event) => patch(row.key, { title_pl: event.target.value })}
              />
            </Field>
            <Field label={L.sectionTitleEn}>
              <Input
                value={row.title_en ?? ""}
                onChange={(event) => patch(row.key, { title_en: event.target.value })}
              />
            </Field>
            <Field label={L.sectionSubtitlePl}>
              <Textarea
                rows={2}
                value={row.subtitle_pl ?? ""}
                onChange={(event) => patch(row.key, { subtitle_pl: event.target.value })}
              />
            </Field>
            <Field label={L.sectionSubtitleEn}>
              <Textarea
                rows={2}
                value={row.subtitle_en ?? ""}
                onChange={(event) => patch(row.key, { subtitle_en: event.target.value })}
              />
            </Field>
          </div>
        </section>
      ))}
    </div>
  );
}
