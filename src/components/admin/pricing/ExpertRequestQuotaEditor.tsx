// Miesięczna pula zapytań do eksperta w progu członkostwa. Pokazuje liczbę,
// której naprawdę użyje serwer - także wtedy, gdy pochodzi z dawnych flag - a
// zapis przenosi ją do jednego pola. Draft JSON jest wspólny z polem surowym,
// więc pozostałe flagi przechodzą nietknięte.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { Json } from "@/integrations/supabase/types";
import { tierExpertRequestQuota } from "@/lib/billing/tiers";
import { ensureI18n as ensureAdminMembershipI18n } from "@/lib/i18n-admin-membership";

type Flags = { [key: string]: Json | undefined };

/** Serwer bierze większą z liczb, więc zostawiona flaga trzymałaby starą pulę. */
const LEGACY_FLAGS = ["chat_inmail_quota_5", "chat_inmail_quota_2"] as const;

function parseDraft(value: string): Flags {
  try {
    const parsed = JSON.parse(value || "{}") as Json;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function ExpertRequestQuotaEditor({
  value,
  onChange,
  disabled,
}: {
  /** Draft pola features jako string JSON (współdzielony z polem surowym). */
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  ensureAdminMembershipI18n();
  const { t } = useTranslation();
  const flags = useMemo(() => parseDraft(value), [value]);
  const direct = flags.chat_direct_gated === true;
  const quota = tierExpertRequestQuota(flags);

  const setQuota = (next: number) => {
    const draft: Flags = { ...flags };
    for (const flag of LEGACY_FLAGS) delete draft[flag];
    if (!Number.isFinite(next) || next <= 0) delete draft.expert_request_quota;
    else draft.expert_request_quota = Math.min(Math.floor(next), 999);
    onChange(JSON.stringify(draft));
  };

  return (
    <div className="space-y-1.5">
      <Label className="text-xs" htmlFor="expert-request-quota">
        {t("adminMembership.expertRequest.label")}
      </Label>
      {direct ? (
        <p className="rounded-[6px] border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
          {t("adminMembership.expertRequest.directNote")}
        </p>
      ) : (
        <div className="flex items-center gap-2">
          <Input
            id="expert-request-quota"
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            step={1}
            disabled={disabled}
            value={quota === 0 ? "" : String(quota)}
            placeholder="0"
            onChange={(e) => setQuota(Number(e.target.value))}
            className="h-9 w-24 text-sm"
          />
          <span className="text-[11px] text-muted-foreground">
            {t("adminMembership.expertRequest.unit")}
          </span>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{t("adminMembership.expertRequest.hint")}</p>
    </div>
  );
}
