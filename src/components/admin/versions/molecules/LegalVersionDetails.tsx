// Molekuła: szczegóły opublikowanej, zaplanowanej albo zarchiwizowanej wersji
// dokumentu prawnego - tylko do odczytu, bo baza nie pozwala ich zmienić
// (dowód: akceptacja wskazuje skrót dokładnie tej treści).
import type { LegalDocumentVersion } from "@/lib/legal/types";
import { useLegalVersionAcceptanceCount } from "@/lib/legal/versions";
import { formatDateTime } from "@/lib/i18n/format";

export function LegalVersionDetails({
  version,
  lang,
}: {
  version: LegalDocumentVersion;
  lang: "pl" | "en";
}) {
  const L = (pl: string, en: string) => (lang === "pl" ? pl : en);
  const count = useLegalVersionAcceptanceCount(version.doc_key === "terms" ? version.id : null);
  const summary = lang === "pl" ? version.change_summary?.pl : version.change_summary?.en;

  return (
    <dl
      className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border border-border p-3 text-xs"
      data-testid="legal-version-details"
    >
      <dt className="text-muted-foreground">{L("Zmiana istotna", "Material change")}</dt>
      <dd>{version.material_change ? L("tak", "yes") : L("nie", "no")}</dd>
      <dt className="text-muted-foreground">{L("Wchodzi w życie", "Takes effect")}</dt>
      <dd>{version.effective_from ? formatDateTime(version.effective_from, lang) : "-"}</dd>
      {version.content_sha256 ? (
        <>
          <dt className="text-muted-foreground">{L("Skrót treści", "Content hash")}</dt>
          <dd className="break-all font-mono" title={version.content_sha256}>
            {version.content_sha256.slice(0, 16)}…
          </dd>
        </>
      ) : null}
      {version.doc_key === "terms" ? (
        <>
          <dt className="text-muted-foreground">{L("Akceptacje", "Acceptances")}</dt>
          <dd>{count.data ?? (count.isError ? "-" : "…")}</dd>
        </>
      ) : null}
      {summary ? (
        <>
          <dt className="text-muted-foreground">{L("Podsumowanie", "Summary")}</dt>
          <dd className="whitespace-pre-line">{summary}</dd>
        </>
      ) : null}
    </dl>
  );
}
