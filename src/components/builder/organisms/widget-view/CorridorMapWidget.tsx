// Widget buildera „Mapa korytarzy": treść widgetu -> `components/features/CorridorMap`. Osobny
// chunk, bo tylko ten widget z rodziny features niesie warstwę państw i nazwy na mapie.
import type { WidgetNode } from "@/lib/builder/types";
import { parseMapRegion } from "@/lib/charts/parse";
import { parseCorridorMarkers, parseCorridors, parseCountryCodes } from "@/lib/features/parse";
import type { CorridorMapConfig } from "@/lib/features/types";
import { CorridorMap } from "@/components/features/CorridorMap";
import { featureFrame, on } from "./featureContent";
import { getStr, type Lang } from "./frame";

const LABELS: Record<string, CorridorMapConfig["labels"]> = { nodes: "nodes", none: "none" };

export function CorridorMapWidgetView({ node, lang }: { node: WidgetNode; lang: Lang }) {
  const c = node.content;
  return (
    <CorridorMap
      lang={lang}
      className="my-0"
      config={{
        ...featureFrame(c, lang),
        // Ten sam zasób geometrii i ten sam parser regionu co mapa danych.
        region: parseMapRegion(getStr(c, "region")),
        corridors: parseCorridors(getStr(c, "corridors")),
        markers: parseCorridorMarkers(getStr(c, "markers")),
        labels: LABELS[getStr(c, "labels")] ?? "all",
        highlightCountries: parseCountryCodes(getStr(c, "highlightCountries")),
        animate: on(c, "animate"),
      }}
    />
  );
}
