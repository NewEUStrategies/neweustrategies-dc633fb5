// Molekuła: katalog powodów rezygnacji.
//
// Ta lista jest podpowiedziami na ekranie rezygnacji, więc jej kolejność i
// treść wprost kształtują to, co klient wybierze - a potem statystyki, na
// których redakcja opiera zmiany w ofercie. Dwa warunki są twarde: nowy powód
// i zapis wymagają etykiety w OBU językach (jednojęzyczna zniknęłaby w drugiej
// wersji ekranu), a wyłączony powód przestaje się pokazywać, ale nie znika z
// historii odpowiedzi.
import { confirmDialog } from "@/lib/appDialogs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Save } from "lucide-react";

import { LabeledField } from "@/components/admin/pricing/atoms/LabeledField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { RowOrderControls } from "@/components/admin/pricing/atoms/RowOrderControls";
import { reasonDraftFromRow, type ReasonDraft } from "@/lib/admin/pricingDrafts";
import type { RetentionReasonRow } from "@/lib/retention/queries";

export function RetentionReasonsEditor({
  reasons,
  addPending,
  savePending,
  deletePending,
  reorderPending,
  onAdd,
  onSave,
  onDelete,
  onReorder,
}: {
  reasons: RetentionReasonRow[];
  addPending: boolean;
  savePending: boolean;
  deletePending: boolean;
  reorderPending: boolean;
  /** Musi ODRZUCIĆ obietnicę przy błędzie - inaczej pola wyczyszczą się po nieudanym zapisie. */
  onAdd: (labels: { label_pl: string; label_en: string }) => Promise<unknown>;
  onSave: (id: string, value: ReasonDraft) => void;
  onDelete: (id: string) => void;
  onReorder: (moved: { fromIndex: number; toIndex: number }) => void;
}) {
  const { t } = useTranslation();
  const ta = (k: string, opts?: Record<string, unknown>) => t(`adminPricing.${k}`, opts);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, ReasonDraft>>({});
  const [newReasonPl, setNewReasonPl] = useState("");
  const [newReasonEn, setNewReasonEn] = useState("");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{ta("retention.reasonsHeading")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <LabeledField label={ta("retention.reasonPl")}>
            {(field) => (
              <Input
                {...field}
                value={newReasonPl}
                onChange={(e) => setNewReasonPl(e.target.value)}
              />
            )}
          </LabeledField>
          <LabeledField label={ta("retention.reasonEn")}>
            {(field) => (
              <Input
                {...field}
                value={newReasonEn}
                onChange={(e) => setNewReasonEn(e.target.value)}
              />
            )}
          </LabeledField>
          <Button
            size="sm"
            disabled={addPending || !newReasonPl.trim() || !newReasonEn.trim()}
            onClick={() => {
              // Pola czyścimy TYLKO po udanym zapisie. Gdy baza odmówi, wpisany
              // tekst musi zostać na ekranie - o błędzie mówi toast z mutacji,
              // a redakcja ma poprawić literówkę, nie pisać powód od nowa.
              void onAdd({ label_pl: newReasonPl, label_en: newReasonEn })
                .then(() => {
                  setNewReasonPl("");
                  setNewReasonEn("");
                })
                .catch(() => {});
            }}
          >
            <Plus aria-hidden="true" />
            {ta("retention.addReason")}
          </Button>
        </div>
        <div className="divide-y divide-border">
          {reasons.map((reason, index) => {
            const value = reasonDrafts[reason.id] ?? reasonDraftFromRow(reason);
            const set = (patch: Partial<ReasonDraft>) =>
              setReasonDrafts((d) => ({ ...d, [reason.id]: { ...value, ...patch } }));
            return (
              <div
                key={reason.id}
                className="grid grid-cols-1 items-center gap-2 py-2 sm:grid-cols-[1fr_1fr_auto_auto]"
              >
                <Input
                  aria-label={ta("retention.reasonPl")}
                  value={value.label_pl}
                  onChange={(e) => set({ label_pl: e.target.value })}
                  className="text-sm"
                />
                <Input
                  aria-label={ta("retention.reasonEn")}
                  value={value.label_en}
                  onChange={(e) => set({ label_en: e.target.value })}
                  className="text-sm"
                />
                <label className="flex min-h-(--form-field-height) items-center gap-2 px-1 text-sm">
                  <Switch checked={value.active} onCheckedChange={(v) => set({ active: v })} />
                  {ta("retention.reasonActive")}
                </label>
                <div className="flex items-center gap-0.5">
                  <RowOrderControls
                    labels={{
                      moveUp: ta("retention.moveUp"),
                      moveDown: ta("retention.moveDown"),
                      delete: ta("retention.reasonDelete"),
                    }}
                    canMoveUp={index > 0}
                    canMoveDown={index < reasons.length - 1}
                    pending={reorderPending}
                    deletePending={deletePending}
                    onMoveUp={() => onReorder({ fromIndex: index, toIndex: index - 1 })}
                    onMoveDown={() => onReorder({ fromIndex: index, toIndex: index + 1 })}
                    onDelete={async () => {
                      if (
                        await confirmDialog({
                          title: ta("retention.reasonDeleteConfirm"),
                          destructive: true,
                          confirmLabel: t("admin.delete"),
                        })
                      )
                        onDelete(reason.id);
                    }}
                  />
                  <Button
                    size="icon"
                    variant="ghost"

                    onClick={() => onSave(reason.id, value)}
                    disabled={savePending || !value.label_pl.trim() || !value.label_en.trim()}
                    aria-label={ta("retention.save")}
                    title={ta("retention.save")}
                  >
                    <Save aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
