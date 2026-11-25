// Typy domeny dokumentów prawnych (regulamin, prywatność, zwroty) wraz z
// walidacją treści zapisywanej w bazie (legal_document_versions.content).
// Treść jest serializowalna: ikony trzymamy jako nazwy, nie komponenty.
import { z } from "zod";

export const LEGAL_DOC_KEYS = [
  "terms",
  "privacy",
  "refunds",
  // Pakiet zgodności 2026-09: dokumenty rozdzielające warstwy, które wcześniej
  // mieszały się w jednej polityce prywatności. Każdy klucz ma odpowiadający mu
  // CHECK w `legal_document_versions.doc_key` - dopisanie klucza tutaj BEZ
  // migracji kończy się odmową zapisu wersji w panelu.
  "rodo",
  "privacy_governance",
  "data_processing",
  "communications",
  "clubs",
  "moderation",
  "events",
  "ai_transparency",
  "subscriptions",
  "statute",
  // Moduł przejrzystości instytucjonalnej 2026-11 (migracja 20261125120000:
  // CHECK `doc_key` i `_legal_assert_doc_key`).
  "corrections_policy",
  "publishing_principles",
] as const;
export type LegalDocKey = (typeof LEGAL_DOC_KEYS)[number];

// `scheduled` (migracja 20261124103000): wersja ogłoszona z terminem wejścia
// w życie - obowiązuje dopiero od `effective_from`, do tego czasu strona
// publiczna pokazuje wersję `published`.
export const LEGAL_VERSION_STATUSES = ["draft", "scheduled", "published", "archived"] as const;
export type LegalVersionStatus = (typeof LEGAL_VERSION_STATUSES)[number];

export interface LegalSectionData {
  id: string;
  icon: string;
  heading: string;
  paragraphs?: readonly string[];
  bullets?: readonly string[];
}

export interface LegalDocCopy {
  eyebrow: string;
  title: string;
  lead: string;
  updated: string;
  footnote?: string;
  sections: readonly LegalSectionData[];
}

export interface LegalDocContent {
  pl: LegalDocCopy;
  en: LegalDocCopy;
}

export interface LegalDocumentVersion {
  id: string;
  doc_key: LegalDocKey;
  label: string;
  status: LegalVersionStatus;
  content: LegalDocContent;
  note: string | null;
  effective_from: string | null;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Zmiana istotna: powiadomienia i co najmniej 14 dni wyprzedzenia. */
  material_change: boolean;
  /** Podsumowanie zmian PL/EN - wymagane przy zmianie istotnej. */
  change_summary: { pl?: string; en?: string } | null;
  /** Skrót treści liczony przy publikacji - dowód przyjętego tekstu. */
  content_sha256: string | null;
}

const sectionSchema = z.object({
  id: z.string().min(1),
  icon: z.string().min(1),
  heading: z.string().min(1),
  paragraphs: z.array(z.string()).optional(),
  bullets: z.array(z.string()).optional(),
});

const copySchema = z.object({
  eyebrow: z.string(),
  title: z.string().min(1),
  lead: z.string(),
  updated: z.string(),
  footnote: z.string().optional(),
  sections: z.array(sectionSchema).max(80),
});

export const legalDocContentSchema = z.object({ pl: copySchema, en: copySchema });

/** Bezpieczny parse treści z bazy - `null` gdy kształt jest nieznany. */
export function safeParseLegalContent(value: unknown): LegalDocContent | null {
  const parsed = legalDocContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
