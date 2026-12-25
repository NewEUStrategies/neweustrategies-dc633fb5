// Organizm: zakładka „Warstwy i benefity" panelu Cennika 2.0.
//
// Marketing warstw (`membership_tiers`) pogrupowany po segmencie: cztery
// liczniki na górze, karta na warstwę, a na końcu koszyk „nieprzypisane".
// Ten ostatni jest tu najważniejszy - warstwa wskazująca segment, którego nie
// ma w katalogu, NIE POKAZUJE SIĘ klientowi w żadnej zakładce cennika, więc
// panel musi ją wyświetlić osobno, zamiast po cichu pominąć.
//
// ZAPIS (S1 def. 11). Cennik jest JEDYNYM pisarzem kolumn marketingu warstwy
// (`TIER_MARKETING_COLUMNS`: nazwy, opisy, benefity, badge, CTA…), Członkostwo
// pisze rdzeń (klucz, ranga, bramki). Zapis idzie przez `useSaveTierMarketing`:
// patch WYŁĄCZNIE zmienionych kolumn i token `updated_at` wiersza, na którym
// redakcja zaczęła edycję. Dawny UPDATE pełnym marketingiem bez tokenu cofał
// zmiany z drugiej karty; teraz to jawny konflikt `40001` z akcją „Wczytaj
// aktualne", która nakłada szkic na świeży wiersz.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crown, Layers, ListChecks, Star, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import { TierMarketingCard } from "@/components/admin/pricing/molecules/TierMarketingCard";
import { showSaveError } from "@/components/admin/pricing/saveErrorToast";
import {
  marketingDraftFromTier,
  marketingDraftValid,
  marketingPatch,
  rebaseMarketingDraft,
  type TierMarketingEditorDraft,
} from "@/components/admin/pricing/tierMarketingDraft";
import { adminMembershipTiersQueryOptions } from "@/components/admin/membership/membershipQueries";
import { audienceIcon } from "@/components/pricing/audienceMeta";
import type { MembershipTierRow } from "@/lib/billing/tiers";
import { useSaveTierMarketing } from "@/lib/billing/tierMutations";
import { ensureI18n as ensurePaywallSyncI18n } from "@/lib/i18n-admin-paywall-sync";
import type { PricingAudienceRow } from "@/lib/pricing/queries";
import { groupTiersByAudience } from "@/lib/admin/tierGroups";
import { toastError } from "@/lib/toastError";

/**
 * Szkic jednej warstwy razem z wierszem, na którym redakcja zaczęła edycję.
 * Baza jest zamrożona w szkicu: odświeżenie katalogu (szyna, druga karta) NIE
 * podmienia tokenu pod niezapisanymi zmianami - inaczej zapis przeszedłby bez
 * konfliktu i nadpisał cudzą zmianę, której redakcja nie widziała.
 */
interface TierEdit {
  base: MembershipTierRow;
  draft: TierMarketingEditorDraft;
}

export function TiersTab({
  audiences,
  tiers,
}: {
  audiences: PricingAudienceRow[];
  tiers: MembershipTierRow[];
}) {
  ensurePaywallSyncI18n();
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const ta = (k: string, opts?: Record<string, unknown>) => t(`adminPricing.${k}`, opts);
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Record<string, TierEdit>>({});
  const saveTier = useSaveTierMarketing();

  const dropEdit = (id: string) =>
    setEdits((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });

  // „Wczytaj aktualne" po konflikcie: świeży wiersz staje się nową bazą
  // (nowy token), a pola zmienione przez redakcję są nakładane na niego -
  // cudza zmiana innych pól zostaje, nasza nie ginie. `fetchQuery` ze
  // `staleTime: 0` czyta bazę TERAZ i tym samym wpisem odświeża katalog obu
  // paneli (Cennik i Członkostwo).
  const reload = async (id: string) => {
    try {
      const rows = await qc.fetchQuery({ ...adminMembershipTiersQueryOptions(), staleTime: 0 });
      const fresh = rows.find((tier) => tier.id === id);
      if (!fresh) {
        dropEdit(id);
        toast.error(ta("tiers.tierGone"));
        return;
      }
      setEdits((current) => {
        const edit = current[id];
        if (!edit) return current;
        return {
          ...current,
          [id]: { base: fresh, draft: rebaseMarketingDraft(edit.draft, edit.base, fresh) },
        };
      });
      toast.info(t("adminPaywall.sync.reloaded"));
    } catch (err) {
      toastError(err, "load");
    }
  };

  const save = async (edit: TierEdit) => {
    const patch = marketingPatch(edit.draft, edit.base);
    if (Object.keys(patch).length === 0) return;
    try {
      await saveTier.mutateAsync({
        id: edit.base.id,
        expectedUpdatedAt: edit.base.updated_at,
        patch,
      });
      toast.success(ta("toast.tierSaved"));
      dropEdit(edit.base.id);
    } catch (err) {
      showSaveError(err, t, () => void reload(edit.base.id));
    }
  };

  const knownKeys = useMemo(() => new Set(audiences.map((a) => a.key)), [audiences]);
  const groups = useMemo(() => groupTiersByAudience(tiers, knownKeys), [tiers, knownKeys]);

  const renderTierCard = (tier: MembershipTierRow) => {
    const edit = edits[tier.id] ?? { base: tier, draft: marketingDraftFromTier(tier) };
    const dirty = Object.keys(marketingPatch(edit.draft, edit.base)).length > 0;
    return (
      <TierMarketingCard
        key={tier.id}
        tier={tier}
        draft={edit.draft}
        audiences={audiences}
        saving={saveTier.isPending}
        canSave={dirty && marketingDraftValid(edit.draft)}
        onChange={(patch) =>
          setEdits((current) => {
            const prev = current[tier.id] ?? edit;
            return { ...current, [tier.id]: { ...prev, draft: { ...prev.draft, ...patch } } };
          })
        }
        onSave={() => void save(edit)}
      />
    );
  };

  const totalTiers = tiers.length;
  const highlighted = tiers.filter((tier) => tier.highlight).length;
  const assignedTiers = tiers.filter(
    (tier) => tier.audience_key && knownKeys.has(tier.audience_key),
  ).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminMetricTile icon={Layers} label={ta("tiers.total")} value={totalTiers} />
        <AdminMetricTile icon={Users} label={ta("tabs.audiences")} value={audiences.length} />
        <AdminMetricTile icon={Star} label={ta("tiers.highlighted")} value={highlighted} />
        <AdminMetricTile
          icon={ListChecks}
          label={ta("tiers.assigned")}
          value={`${assignedTiers}/${totalTiers}`}
          tone={assignedTiers < totalTiers ? "warn" : "neutral"}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-sm text-muted-foreground">{ta("tiers.coreHint")}</p>
        <Button asChild size="sm" variant="outline">
          <Link to="/admin/membership">
            <Crown aria-hidden="true" />
            {ta("tiers.openMembership")}
          </Link>
        </Button>
      </div>

      {audiences.map((audience) => {
        const list = groups.byAudience.get(audience.key) ?? [];
        if (list.length === 0) return null;
        const Icon = audienceIcon(audience.icon);
        return (
          <section key={audience.key} className="space-y-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <h2 className="m-0 truncate text-base font-semibold">
                {lang === "en" ? audience.name_en : audience.name_pl}
              </h2>
              <span className="font-mono text-xs text-muted-foreground">{audience.key}</span>
              <span className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-[11px] leading-none text-muted-foreground">
                {ta("audiences.tiersCount", { count: list.length })}
              </span>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">{list.map(renderTierCard)}</div>
          </section>
        );
      })}

      {groups.unassigned.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="m-0 text-base font-semibold">{ta("tiers.unassigned")}</h2>
            <p className="m-0 mt-0.5 text-sm text-muted-foreground">{ta("tiers.unassignedHint")}</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">{groups.unassigned.map(renderTierCard)}</div>
        </section>
      )}
    </div>
  );
}
