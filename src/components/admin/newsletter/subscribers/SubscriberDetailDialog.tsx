// SubscriberDetailDialog - szczegoly subskrybenta newslettera.
// Otwierany klikniciem wiersza w SubscribersPanel. Pokazuje pelne dane
// z newsletter_subscribers wraz z consents i meta (JSONB) w czytelnym
// atomowym layoucie. Read-only w Turze 3; edycja statusow w kolejnej.
//
// I9d-Y2b (R1.8): pozycja `email_measurement_declared` w `consents` to
// DEKLARACJA z osobnego pola pomiaru (zaznaczone w formularzu), nie zgoda.
// Deklaracja nie zmienia się po decyzji właściciela skrzynki ani po
// wygaśnięciu oferty, więc etykieta nie może mówić na stałe „czeka na
// potwierdzenie" (przegląd R1 - ui-r1-1). Okno dociąga RZECZYWISTY stan
// z czytelnika zgody w bazie (`getSubscriberMeasurementConsent` ->
// `email_measurement_state`, tylko gdy jest deklaracja) i pokazuje
// „zadeklarowana w formularzu - zgoda udzielona" albo „- bez zgody"; dopóki
// stanu nie ma (odczyt w toku, błąd) - neutralnie „zadeklarowana
// w formularzu" z odesłaniem do rejestru zgód (historia zgód kontaktu
// w CRM, klucz `email_measurement`).
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { sanitizeHtml } from "@/lib/sanitize";
import { getSubscriberMeasurementConsent } from "@/lib/newsletter-admin.functions";
import {
  declaredMeasurementView,
  type DeclaredMeasurementView,
  type SubscriberMeasurementConsent,
} from "@/lib/newsletter/subscriberMeasurementState";
import { consentEntryState, formatTimestamp, readConsents, readMeta } from "./subscriberDetail";

/**
 * Kolumny czytane przez ten kod - WYPROWADZONE z wygenerowanych typów.
 * Ręcznie przepisany kształt wiersza rozjeżdża się z bazą bez żadnego sygnału,
 * bo `as unknown as` kasuje różnicę; `Pick` po `Tables<>` zamienia zmianę
 * kolumny w migracji na błąd kompilacji dokładnie tutaj.
 */
type FullSubRow = Pick<
  Tables<"newsletter_subscribers">,
  | "id"
  | "email"
  | "display_name"
  | "first_name"
  | "last_name"
  | "language"
  | "status"
  | "source"
  | "source_form_name"
  | "created_at"
  | "confirmed_at"
  | "unsubscribed_at"
  | "updated_at"
  | "meta"
  | "consents"
  | "user_agent"
>;

export function SubscriberDetailDialog({
  subscriberId,
  onOpenChange,
}: {
  subscriberId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const open = !!subscriberId;
  const { data, isLoading } = useQuery({
    queryKey: ["newsletter-subscriber", subscriberId],
    enabled: open,
    queryFn: async (): Promise<FullSubRow | null> => {
      if (!subscriberId) return null;
      const { data, error } = await supabase
        .from("newsletter_subscribers")
        .select(
          "id, email, display_name, first_name, last_name, language, status, source, source_form_name, created_at, confirmed_at, unsubscribed_at, updated_at, meta, consents, user_agent",
        )
        .eq("id", subscriberId)
        .maybeSingle();
      if (error) throw error;
      return (data as FullSubRow) ?? null;
    },
  });

  // Rzeczywisty stan zgody na pomiar - tylko gdy wiersz ma deklarację z pola
  // pomiaru (bez niej okno nic o pomiarze nie mówi, więc nie pyta serwera).
  const consents = data ? readConsents(data.consents) : [];
  const hasDeclaration = consents.some((c) => consentEntryState(c) === "declared");
  const fetchMeasurement = useServerFn(getSubscriberMeasurementConsent);
  const measurement = useQuery({
    queryKey: ["newsletter-subscriber", subscriberId, "measurement"],
    enabled: open && hasDeclaration,
    queryFn: (): Promise<SubscriberMeasurementConsent> =>
      fetchMeasurement({ data: { subscriberId: subscriberId ?? "" } }),
  });
  const declaredView = declaredMeasurementView(measurement.data);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{data?.email ?? "Subskrybent"}</DialogTitle>
          <DialogDescription>
            {data?.display_name ??
              [data?.first_name, data?.last_name].filter(Boolean).join(" ") ??
              "-"}
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        )}

        {data && (
          <div className="space-y-5">
            <Section title="Podstawowe">
              <Row label="Status" value={<StatusBadge status={data.status} />} />
              <Row
                label="Jezyk"
                value={<span className="uppercase text-xs">{data.language}</span>}
              />
              <Row label="Zrodlo" value={data.source ?? "-"} />
              <Row label="Formularz" value={data.source_form_name ?? "-"} />
            </Section>

            <Section title="Timeline">
              <Row label="Utworzono" value={formatTimestamp(data.created_at)} />
              <Row label="Potwierdzono" value={formatTimestamp(data.confirmed_at)} />
              <Row label="Wypisano" value={formatTimestamp(data.unsubscribed_at)} />
              <Row label="Aktualizacja" value={formatTimestamp(data.updated_at)} />
            </Section>

            <Section title="Zgody">
              {consents.length ? (
                <ul className="space-y-2">
                  {consents.map((c, i) => {
                    const state = consentEntryState(c);
                    return (
                      <li
                        key={i}
                        data-consent-state={state}
                        className="p-3 rounded-md bg-muted/40 border border-border/60 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono uppercase tracking-wider">{c.key ?? "-"}</span>
                          <span
                            className={
                              state === "given"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : state === "declared"
                                  ? "text-foreground"
                                  : "text-muted-foreground"
                            }
                          >
                            {state === "given"
                              ? "✓ udzielona"
                              : state === "declared"
                                ? DECLARED_LABEL[declaredView]
                                : "brak"}
                          </span>
                        </div>
                        {state === "declared" && (
                          <p
                            className="text-muted-foreground"
                            data-measurement-state={declaredView}
                          >
                            Zaznaczenie pola pomiaru nie jest zgodą - zgodę na pomiar otwarć i
                            kliknięć zapisuje dopiero potwierdzenie właściciela skrzynki.{" "}
                            {declaredNote(declaredView, measurement.data, measurement.isPending)}
                          </p>
                        )}
                        {c.text && (
                          <div
                            className="text-muted-foreground [&_a]:underline"
                            dangerouslySetInnerHTML={{ __html: sanitizeHtml(c.text) }}
                          />
                        )}
                        {c.at && (
                          <div className="text-muted-foreground/70 text-[10px]">
                            {formatTimestamp(c.at)}
                            {c.lang ? ` • ${c.lang.toUpperCase()}` : ""}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">Brak zapisanych zgod.</p>
              )}
            </Section>

            <Section title="Metadane">
              {readMeta(data.meta).length ? (
                <dl className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-1 text-xs">
                  {readMeta(data.meta).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted-foreground font-mono">{k}</dt>
                      <dd className="break-words">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-muted-foreground">Brak metadanych.</p>
              )}
            </Section>

            {data.user_agent && (
              <Section title="Klient">
                <p className="text-[11px] font-mono text-muted-foreground break-all">
                  {data.user_agent}
                </p>
              </Section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Etykieta deklaracji - stan zgody z czytelnika w bazie, nigdy stałe „czeka". */
const DECLARED_LABEL: Record<DeclaredMeasurementView, string> = {
  granted: "zadeklarowana w formularzu - zgoda udzielona",
  notGranted: "zadeklarowana w formularzu - bez zgody",
  unknown: "zadeklarowana w formularzu",
};

/** Dopisek pod deklaracją: skąd stan i co znaczy (albo czemu go nie ma). */
function declaredNote(
  view: DeclaredMeasurementView,
  state: SubscriberMeasurementConsent | undefined,
  pending: boolean,
): string {
  if (view === "granted") {
    const off =
      state?.result === "ok" && !state.enabled
        ? " Pomiar jest jednak wyłączony w ustawieniach newslettera."
        : "";
    return `Rejestr zgód: zgoda na pomiar udzielona - potwierdzona przez właściciela skrzynki.${off}`;
  }
  if (view === "notGranted") {
    return "Rejestr zgód: zgody na pomiar nie ma - właściciel skrzynki jej nie potwierdził albo odmówił, zgoda została wycofana, oferta wygasła albo subskrypcja nie jest aktywna.";
  }
  if (pending) return "Sprawdzam stan w rejestrze zgód…";
  return "Stanu z rejestru zgód nie udało się odczytać - historia decyzji: historia zgód kontaktu w CRM (klucz email_measurement).";
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 text-sm">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div>{value}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const style =
    status === "subscribed"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : status === "pending"
        ? "bg-brand/10 text-brand-ink dark:text-brand"
        : "bg-muted text-muted-foreground";
  return (
    <span className={`text-[11px] px-2 py-0.5 rounded-[6px] font-medium ${style}`}>{status}</span>
  );
}
