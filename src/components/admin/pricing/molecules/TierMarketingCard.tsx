// Molekuła: karta marketingu JEDNEJ warstwy członkostwa.
//
// Pięć grup pól, które decydują o tym, co klient widzi na `/pricing`: nazwa
// i opis warstwy (od S1 właścicielem jest cennik - Członkostwo pokazuje je
// tylko do odczytu, def. 11), przypisanie do segmentu i badge, tryb przycisku
// zakupu z linkiem kontaktowym, nota cenowa i przełącznik „za miejsce", oraz
// lista benefitów. Rangi, ceny i bramki dostępu należą do `/admin/membership`
// i `/admin/paywall` - tutaj ich NIE MA świadomie, żeby dwa panele nie
// zapisywały tych samych kolumn.
//
// Karta nie ma własnego stanu: szkic i zapis wstrzykuje zakładka, więc
// „niezapisane zmiany" żyją w jednym miejscu dla wszystkich warstw.
import { useTranslation } from "react-i18next";
import { Save, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { LabeledField } from "@/components/admin/pricing/atoms/LabeledField";
import { FieldGroup } from "@/components/admin/pricing/atoms/FieldGroup";
import { TierBenefitsEditor } from "@/components/admin/pricing/TierBenefitsEditor";
import type { MembershipTierRow } from "@/lib/billing/tiers";
import type { PricingAudienceRow } from "@/lib/pricing/queries";
import type { TierMarketingEditorDraft } from "@/components/admin/pricing/tierMarketingDraft";
import { CTA_MODES, NO_AUDIENCE } from "@/lib/admin/pricingDrafts";
import { rankTone as toneForRank } from "@/lib/admin/rankTone";

export function TierMarketingCard({
  tier,
  draft,
  audiences,
  saving,
  canSave = true,
  onChange,
  onSave,
}: {
  tier: MembershipTierRow;
  draft: TierMarketingEditorDraft;
  audiences: PricingAudienceRow[];
  saving: boolean;
  /** Szkic różni się od bazy i ma nazwy w obu językach - inaczej zapis nie ma sensu. */
  canSave?: boolean;
  onChange: (patch: Partial<TierMarketingEditorDraft>) => void;
  onSave: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const ta = (k: string, opts?: Record<string, unknown>) => t(`adminPricing.${k}`, opts);
  const tierName = lang === "en" ? tier.name_en : tier.name_pl;
  const namesMissing = !draft.name_pl.trim() || !draft.name_en.trim();
  const badgeText = lang === "en" ? draft.badge_en : draft.badge_pl;
  const rankTone = toneForRank(tier.rank);
  return (
    <Card className={draft.highlight ? "border-brand" : undefined}>
      <CardHeader className="border-b border-border/60 pb-3">
        <CardTitle className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="truncate font-semibold">{tierName}</span>
          <span className="font-mono text-xs font-normal text-muted-foreground">{tier.key}</span>
          <span
            className={`inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium leading-none ${rankTone.pill}`}
          >
            {ta("tiers.rankBadge")} {tier.rank}
          </span>
          {draft.highlight ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-md bg-brand/10 px-1.5 text-[11px] font-medium leading-none text-brand-ink dark:text-brand">
              <Star className="size-3 shrink-0" aria-hidden="true" />
              {ta("tiers.highlight")}
            </span>
          ) : null}
          {badgeText ? (
            <span className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-[11px] font-medium leading-none text-muted-foreground">
              {badgeText}
            </span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 pt-4">
        <FieldGroup title={ta("tiers.naming")}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <LabeledField label={ta("tiers.namePl")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.name_pl}
                  aria-invalid={!draft.name_pl.trim() || undefined}
                  onChange={(e) => onChange({ name_pl: e.target.value })}
                />
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.nameEn")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.name_en}
                  aria-invalid={!draft.name_en.trim() || undefined}
                  onChange={(e) => onChange({ name_en: e.target.value })}
                />
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.descriptionPl")} className="sm:col-span-2">
              {(field) => (
                <Textarea
                  {...field}
                  rows={2}
                  value={draft.description_pl}
                  onChange={(e) => onChange({ description_pl: e.target.value })}
                />
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.descriptionEn")} className="sm:col-span-2">
              {(field) => (
                <Textarea
                  {...field}
                  rows={2}
                  value={draft.description_en}
                  onChange={(e) => onChange({ description_en: e.target.value })}
                />
              )}
            </LabeledField>
          </div>
          {namesMissing && (
            <p role="alert" className="mt-1 text-[11px] text-destructive">
              {ta("tiers.nameRequired")}
            </p>
          )}
        </FieldGroup>

        <FieldGroup title={ta("tiers.presentation")}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <LabeledField label={ta("tiers.audience")} className="sm:col-span-1">
              {(field) => (
                <Select
                  value={draft.audience_key}
                  onValueChange={(v) => onChange({ audience_key: v })}
                >
                  <SelectTrigger {...field}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_AUDIENCE}>{ta("tiers.none")}</SelectItem>
                    {audiences.map((audience) => (
                      <SelectItem key={audience.key} value={audience.key}>
                        {lang === "en" ? audience.name_en : audience.name_pl} ({audience.key})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.badgePl")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.badge_pl}
                  onChange={(e) => onChange({ badge_pl: e.target.value })}
                  placeholder="Najpopularniejszy"
                />
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.badgeEn")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.badge_en}
                  onChange={(e) => onChange({ badge_en: e.target.value })}
                  placeholder="Most popular"
                />
              )}
            </LabeledField>
          </div>
          <label className="mt-3 flex items-start gap-2">
            <Switch checked={draft.highlight} onCheckedChange={(v) => onChange({ highlight: v })} />
            <span className="flex flex-col">
              <span className="text-sm">{ta("tiers.highlight")}</span>
              <span className="text-xs text-muted-foreground">{ta("tiers.highlightHint")}</span>
            </span>
          </label>
          {/* Cennik v6.2: Enterprise i Partner Biznesowy działają (ranga,
              uprawnienia, kluby), ale nie są oferowane publicznie. */}
          <label className="mt-3 flex items-start gap-2">
            <Switch
              checked={draft.pricing_visible}
              onCheckedChange={(v) => onChange({ pricing_visible: v })}
            />
            <span className="flex flex-col">
              <span className="text-sm">{ta("tiers.pricingVisible")}</span>
              <span className="text-xs text-muted-foreground">
                {ta("tiers.pricingVisibleHint")}
              </span>
            </span>
          </label>
        </FieldGroup>

        <FieldGroup title={ta("tiers.ctaMode")}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <LabeledField label={ta("tiers.ctaMode")} hint={ta("tiers.ctaModeHint")}>
              {(field) => (
                <Select value={draft.cta_mode} onValueChange={(v) => onChange({ cta_mode: v })}>
                  <SelectTrigger {...field}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CTA_MODES.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {ta(`tiers.ctaModes.${mode}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.contactUrl")} hint={ta("tiers.contactUrlHint")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.contact_url}
                  onChange={(e) => onChange({ contact_url: e.target.value })}
                  placeholder={ta("tiers.contactUrlPlaceholder")}
                />
              )}
            </LabeledField>
          </div>
        </FieldGroup>

        <FieldGroup title={ta("tiers.price")}>
          <label className="flex items-start gap-2">
            <Switch checked={draft.per_seat} onCheckedChange={(v) => onChange({ per_seat: v })} />
            <span className="flex flex-col">
              <span className="text-sm">{ta("tiers.perSeat")}</span>
              <span className="text-xs text-muted-foreground">{ta("tiers.perSeatHint")}</span>
            </span>
          </label>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <LabeledField label={ta("tiers.priceNotePl")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.price_note_pl}
                  onChange={(e) => onChange({ price_note_pl: e.target.value })}
                  placeholder="2-20 miejsc"
                />
              )}
            </LabeledField>
            <LabeledField label={ta("tiers.priceNoteEn")}>
              {(field) => (
                <Input
                  {...field}
                  value={draft.price_note_en}
                  onChange={(e) => onChange({ price_note_en: e.target.value })}
                  placeholder="2-20 seats"
                />
              )}
            </LabeledField>
          </div>
        </FieldGroup>

        <FieldGroup title={ta("benefits.heading")}>
          <TierBenefitsEditor
            value={draft.benefits}
            onChange={(benefits) => onChange({ benefits })}
          />
        </FieldGroup>

        <div className="flex justify-end">
          <Button
            size="sm"
            variant={canSave ? "default" : "outline"}
            disabled={saving || !canSave}
            onClick={onSave}
          >
            <Save aria-hidden="true" />
            {ta("tiers.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
