// Slot reklamowy wstawiony ręcznie (widget buildera): jeden slot po ID,
// renderowany przez AdSlotView w syntetycznym placemencie.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { AdSlotView } from "@/components/AdSlot";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { useBuilderMode } from "@/lib/content-model/editorCanvas";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { cardWidth } from "@/lib/content-model/tileGrid";
import {
  matchesAdTargeting,
  parseAdTargeting,
  PUBLIC_AD_SLOT_COLUMNS,
  type AdLanguage,
  type AdPlacementWithSlot,
  type PublicAdSlot,
} from "@/lib/ads/types";

interface Props {
  slotId: string;
  lang: AdLanguage;
  className?: string;
}

export function AdSlotById({ slotId, lang, className }: Props) {
  const { t } = useTranslation();
  const inCanvas = useBuilderMode() !== null;
  const post = useCurrentPostCtx();
  const { data, isPending, isError } = useQuery({
    // Kanwa ma osobny wpis: wstrzymany slot nie może trafić do cache strony.
    queryKey: inCanvas ? ["ad_slot", slotId, "canvas"] : ["ad_slot", slotId],
    enabled: !!slotId,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<PublicAdSlot | null> => {
      // Kolumny publiczne, nie `*`: `notes` to notatki operatora, nie treść
      // reklamy (patrz `PublicAdSlot`).
      const byId = supabase.from("ad_slots").select(PUBLIC_AD_SLOT_COLUMNS).eq("id", slotId);
      // Kanwa czyta też wstrzymane, żeby podać powód braku reklamy.
      const { data, error } = await (inCanvas ? byId : byId.eq("status", "active")).maybeSingle();
      if (error) throw error;
      return (data as PublicAdSlot | null) ?? null;
    },
  });

  const hint = (key: string, name?: string) => (
    <CanvasHint className={className}>{t(`builder.canvasHint.${key}`, { name })}</CanvasHint>
  );
  if (!slotId) return hint("adSlotPick");
  if (isError) return hint("loadFailed");
  if (isPending) return null;
  if (!data) return hint("adSlotGone");
  if (data.status !== "active") return hint("adSlotPaused", data.name);
  // Te same reguły co w strefach reklamowych (`useAdPlacements`).
  const targeted = matchesAdTargeting(parseAdTargeting(data.targeting), {
    categorySlugs: (post?.categories ?? []).map((c) => c.slug),
    tagSlugs: (post?.tags ?? []).map((tag) => tag.slug),
    language: lang,
  });
  if (!targeted) return hint("adSlotTargeting", data.name);

  const placement: AdPlacementWithSlot = {
    id: `inline-${data.id}`,
    tenant_id: data.tenant_id,
    slot_id: data.id,
    // Własna strefa: widget stoi gdziekolwiek, więc czytnik ekranu nie może
    // zapowiadać reklamy „nad artykułem".
    position: "inline",
    page_type: "all",
    page_id: null,
    config: {},
    sort_order: 0,
    active: true,
    starts_at: null,
    ends_at: null,
    created_at: data.created_at,
    updated_at: data.updated_at,
    slot: data,
  };
  // Kontener reklamy zna tylko procent szerokości, więc wyrównany slot znikał.
  return (
    <div style={cardWidth(data.width ?? 0)}>
      <AdSlotView placement={placement} className={className} />
    </div>
  );
}
