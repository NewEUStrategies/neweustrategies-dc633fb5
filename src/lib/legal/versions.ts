// Zarządzanie wersjami dokumentów prawnych w panelu: lista, zapis szkicu,
// publikacja (atomowa, przez RPC) i usunięcie. Zapisy chroni RLS
// (administrator / edytor w obrębie tenanta).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { legalVersionQueryKey } from "./useLegalDocument";
import { toJson } from "@/lib/builder/types";
import {
  safeParseLegalContent,
  type LegalDocContent,
  type LegalDocKey,
  type LegalDocumentVersion,
  type LegalVersionStatus,
} from "./types";

const SELECT =
  "id, doc_key, label, status, content, note, effective_from, published_at, created_by, created_at, updated_at, material_change, change_summary, content_sha256";

interface RawRow {
  id: string;
  doc_key: string;
  label: string;
  status: string;
  content: unknown;
  note: string | null;
  effective_from: string | null;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Kolumny z migracji 20261124103000 - opcjonalne w kształcie, bo starsze
  // odczyty (i testy) ich nie niosą; brak = zmiana nieistotna, bez skrótu.
  material_change?: boolean | null;
  change_summary?: unknown;
  content_sha256?: string | null;
}

function toChangeSummary(value: unknown): { pl?: string; en?: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const out: { pl?: string; en?: string } = {};
  if (typeof record.pl === "string") out.pl = record.pl;
  if (typeof record.en === "string") out.en = record.en;
  return out.pl === undefined && out.en === undefined ? null : out;
}

export function toLegalVersion(row: RawRow): LegalDocumentVersion | null {
  const content = safeParseLegalContent(row.content);
  if (!content) return null;
  return {
    id: row.id,
    doc_key: row.doc_key as LegalDocKey,
    label: row.label,
    status: row.status as LegalVersionStatus,
    content,
    note: row.note,
    effective_from: row.effective_from,
    published_at: row.published_at,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    material_change: row.material_change === true,
    change_summary: toChangeSummary(row.change_summary),
    content_sha256: row.content_sha256 ?? null,
  };
}

export const legalVersionsKey = (key: LegalDocKey) => ["admin", "legal-versions", key] as const;

export function useLegalVersions(docKey: LegalDocKey) {
  return useQuery({
    queryKey: legalVersionsKey(docKey),
    queryFn: async (): Promise<LegalDocumentVersion[]> => {
      const { data, error } = await supabase
        .from("legal_document_versions")
        .select(SELECT)
        .eq("doc_key", docKey)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as RawRow[])
        .map(toLegalVersion)
        .filter((v): v is LegalDocumentVersion => v !== null);
    },
  });
}

export interface CreateLegalVersionInput {
  docKey: LegalDocKey;
  label: string;
  note?: string | null;
  content: LegalDocContent;
}

export function useLegalVersionActions(docKey: LegalDocKey) {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: legalVersionsKey(docKey) });
    void qc.invalidateQueries({ queryKey: legalVersionQueryKey(docKey) });
  };

  const create = useMutation({
    mutationFn: async (input: CreateLegalVersionInput) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("legal_document_versions").insert({
        doc_key: input.docKey,
        label: input.label,
        note: input.note ?? null,
        content: toJson(input.content),
        created_by: auth.user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const publish = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("publish_legal_version", { _id: id });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const unpublish = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("legal_document_versions")
        .update({ status: "archived" })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("legal_document_versions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  // Ustawienia publikacji szkicu: zmiana istotna, podsumowanie i termin.
  // Opublikowanej wersji baza nie pozwala zmienić (`legal_version_immutable`),
  // więc panel wysyła to wyłącznie dla szkiców.
  const updateDraft = useMutation({
    mutationFn: async (input: {
      id: string;
      material_change: boolean;
      change_summary: { pl: string; en: string } | null;
      effective_from: string | null;
    }) => {
      const { error } = await supabase
        .from("legal_document_versions")
        .update({
          material_change: input.material_change,
          change_summary: input.change_summary ? toJson(input.change_summary) : null,
          effective_from: input.effective_from,
        })
        .eq("id", input.id)
        .eq("status", "draft");
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { create, publish, unpublish, remove, updateDraft };
}

/** Liczba akceptacji wersji (polityka odczytu personelu najemcy). */
export function useLegalVersionAcceptanceCount(versionId: string | null) {
  return useQuery({
    queryKey: ["admin", "legal-version-acceptances", versionId],
    enabled: Boolean(versionId),
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase
        .from("legal_acceptances")
        .select("id", { count: "exact", head: true })
        .eq("version_id", versionId as string);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Kody błędów publikacji i zapisu wersji, które panel tłumaczy wprost. */
export type LegalVersionErrorCode =
  | "legal_change_summary_required"
  | "legal_notice_period_too_short"
  | "legal_version_immutable"
  | "legal_version_in_use";

export function legalVersionErrorCode(
  error: { message?: string; code?: string } | null | undefined,
): LegalVersionErrorCode | null {
  const message = error?.message ?? "";
  if (message.includes("legal_change_summary_required")) return "legal_change_summary_required";
  if (message.includes("legal_notice_period_too_short")) return "legal_notice_period_too_short";
  if (message.includes("legal_version_immutable")) return "legal_version_immutable";
  // Wersja przyjęta przez kogokolwiek jest chroniona kluczem obcym RESTRICT.
  if (error?.code === "23503" || message.includes("legal_acceptances")) {
    return "legal_version_in_use";
  }
  return null;
}

/** Minimalne wyprzedzenie zmiany istotnej (art. 384¹ KC, sekcja „Zmiany regulaminu”). */
export const MATERIAL_CHANGE_NOTICE_DAYS = 14;

/** Lokalny dzień "YYYY-MM-DD" z ISO - do natywnego pola daty, bez przesunięcia o dzień. */
export function isoToLocalDay(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** ISO lokalnej północy wybranego dnia (zmiana wchodzi w życie od początku dnia). */
export function localDayToIso(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const d = new Date(`${day}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Walidacja ustawień publikacji szkicu po stronie panelu (baza sprawdza to samo). */
export function validateDraftPublication(
  input: {
    material_change: boolean;
    change_summary: { pl?: string; en?: string } | null;
    effective_from: string | null;
  },
  now: Date = new Date(),
): LegalVersionErrorCode | null {
  if (!input.material_change) return null;
  const pl = input.change_summary?.pl?.trim() ?? "";
  const en = input.change_summary?.en?.trim() ?? "";
  if (!pl || !en) return "legal_change_summary_required";
  const minimum = now.getTime() + MATERIAL_CHANGE_NOTICE_DAYS * 24 * 60 * 60 * 1000;
  if (!input.effective_from || new Date(input.effective_from).getTime() < minimum) {
    return "legal_notice_period_too_short";
  }
  return null;
}
