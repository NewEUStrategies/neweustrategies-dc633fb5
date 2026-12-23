// Organism: edytor widgetu „Mapa świata". Lista połączeń: początek i koniec
// łuku, każdy z nazwą, położeniem i (opcjonalnie) profilem osoby.
//
// Redaktor zna kraj, a nie współrzędne, więc wybór kraju WPISUJE jego środek
// w pola położenia. Kraj nie ma własnego klucza - strona czyta same współrzędne.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelSection } from "@/components/admin/editor-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { countryNamer } from "@/lib/admin/dashboard/labels";
import { useAdminLang } from "@/lib/builder/labelsEn";
import { WIDGET_SCHEMAS, type SchemaField } from "@/lib/builder/schemas";
import { worldMapSource } from "@/lib/builder/worldMapContent";
import { asNum, asStr } from "@/lib/content-model/contentValue";
import { COUNTRY_CENTROIDS } from "@/lib/maps/countryCentroids";
import { coerceLat, coerceLng } from "@/lib/maps/geoCoords";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { ProfilePicker } from "./ProfilePicker";
import { ItemFields } from "./SchemaItemList";
import { itemText, itemsOf, newItemId, saveItems, type EditorProps, type Item } from "./shared";

const SCHEMA = WIDGET_SCHEMAS["world-map"] ?? [];
const HEADING = ["title", "subtitle"];
const APPEARANCE = ["fit", "showLabels"];
const COLORS = ["lineColor", "pointColor", "dotColor", "bgColor"];

/** Klucze, które ten edytor rysuje sam; panel nie powtarza ich pod spodem. */
export const WORLD_MAP_EDITOR_HANDLED_KEYS: ReadonlySet<string> = new Set<string>([
  "source",
  "connections",
  ...COLORS,
  ...SCHEMA.map((field) => field.key),
]);

const POINTS = ["start", "end"] as const;

/** Nowe połączenie zaczyna się tam, gdzie ostatnie (układ „centrala i kraje"). */
const newConnection = (previous: Item | undefined): Item => ({
  id: newItemId("wm"),
  startLabel_pl: asStr(previous?.startLabel_pl),
  startLabel_en: asStr(previous?.startLabel_en),
  startLat: asNum(previous?.startLat, 50.85),
  startLng: asNum(previous?.startLng, 4.35),
  startUserId: "",
  endLabel_pl: "",
  endLabel_en: "",
  endUserId: "",
  href: "",
});

function useTexts() {
  const { t } = useTranslation();
  return (key: string) => t(`builder.worldMapEditor.${key}`);
}

export function WorldMapEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const text = useTexts();
  const connections = itemsOf(c, "connections");
  const experts = worldMapSource(c) === "experts";
  const field = (schema: SchemaField) => (
    <SchemaFieldControl
      key={schema.key}
      field={schema}
      lang={lang}
      content={c}
      setContent={setContent}
    />
  );
  const fields = (wanted: (key: string) => boolean) =>
    SCHEMA.filter((f) => wanted(f.key) && (f.visibleWhen?.(c) ?? true)).map(field);

  return (
    <div className="space-y-3">
      {fields((key) => HEADING.includes(key))}
      {field({
        key: "source",
        type: "select",
        label: text("source"),
        hint: experts ? text("sourceHint") : undefined,
        default: "manual",
        options: [
          { value: "manual", label: text("sourceManual") },
          { value: "experts", label: text("sourceExperts") },
        ],
      })}
      <ItemList
        label={text("connections")}
        items={connections}
        onChange={saveItems("connections", props)}
        titleOf={(connection) => {
          const [start, end] = POINTS.map((point) => itemText(connection, `${point}Label`, lang));
          return start || end ? `${start || text("start")} → ${end || text("end")}` : "";
        }}
        create={() => newConnection(connections.at(-1))}
        duplicate={(connection) => ({ ...connection, id: newItemId("wm") })}
      >
        {(connection, change) => (
          <>
            {POINTS.map((point) => (
              <PointFields
                key={point}
                point={point}
                connection={connection}
                onChange={change}
                lang={lang}
                experts={experts}
              />
            ))}
            <ItemFields
              item={connection}
              onChange={change}
              lang={lang}
              fields={[
                {
                  key: "href",
                  type: "url",
                  label: text("link"),
                  hint: experts ? text("linkHint") : undefined,
                },
              ]}
            />
          </>
        )}
      </ItemList>
      <PanelSection id="content.behaviour" title={text("behaviour")}>
        {fields((key) => !HEADING.includes(key) && !APPEARANCE.includes(key))}
      </PanelSection>
      <PanelSection id="content.appearance" title={text("appearance")} hint={text("colorHint")}>
        {fields((key) => APPEARANCE.includes(key))}
        {COLORS.map((key) => field({ key, type: "color", label: text(key) }))}
      </PanelSection>
    </div>
  );
}

function PointFields({
  point,
  connection,
  onChange,
  lang,
  experts,
}: {
  point: (typeof POINTS)[number];
  connection: Item;
  onChange: (next: (connection: Item) => Item) => void;
  lang: "pl" | "en";
  experts: boolean;
}) {
  const text = useTexts();
  const uiLang = useAdminLang();
  const countries = useMemo(() => {
    const nameOf = countryNamer(uiLang);
    return COUNTRY_CENTROIDS.map(({ id, en }) => {
      const name = nameOf(id);
      return { id, name: name === id ? en : name };
    }).sort((a, b) => a.name.localeCompare(b.name, uiLang));
  }, [uiLang]);

  const set = (values: Item) => onChange((current) => ({ ...current, ...values }));
  const lat = asNum(connection[`${point}Lat`], NaN);
  const lng = asNum(connection[`${point}Lng`], NaN);
  const picked = COUNTRY_CENTROIDS.find((country) => country.lat === lat && country.lng === lng);
  const missing = Number.isNaN(lat) || Number.isNaN(lng);

  const coordinate = (
    key: "Lat" | "Lng",
    value: number,
    limit: number,
    valid: boolean,
    range: string,
  ) => (
    <PropField label={text(key === "Lat" ? "lat" : "lng")}>
      <ClampedNumberInput
        value={Number.isNaN(value) ? undefined : value}
        min={-limit}
        max={limit}
        step={0.01}
        precision={6}
        invalid={!valid && !Number.isNaN(value)}
        onCommit={(next) => next !== undefined && set({ [`${point}${key}`]: next })}
      />
      {!valid && !Number.isNaN(value) ? (
        <p className="mt-0.5 text-[11px] text-destructive">{range}</p>
      ) : null}
    </PropField>
  );

  return (
    <>
      <h4 className="pt-1">{text(point)}</h4>
      {experts ? (
        <PropField label={text("profile")} hint={text("profileHint")}>
          <ProfilePicker
            value={asStr(connection[`${point}UserId`])}
            onPick={(profile) => set({ [`${point}UserId`]: profile.id })}
            onClear={() => set({ [`${point}UserId`]: "" })}
          />
        </PropField>
      ) : null}
      <ItemFields
        item={connection}
        onChange={onChange}
        lang={lang}
        fields={[{ key: `${point}Label`, type: "i18nText", label: text("pointLabel") }]}
      />
      <PropField label={text("country")} hint={text(missing ? "missingHint" : "countryHint")}>
        <Select
          value={picked?.id ?? ""}
          onValueChange={(id) => {
            const country = COUNTRY_CENTROIDS.find((candidate) => candidate.id === id);
            // Obie współrzędne jednym zapisem: osobne nadpisywałyby się nawzajem.
            if (country) set({ [`${point}Lat`]: country.lat, [`${point}Lng`]: country.lng });
          }}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder={text("countryPh")} />
          </SelectTrigger>
          <SelectContent>
            {countries.map((country) => (
              <SelectItem key={country.id} value={country.id}>
                {country.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      <div className="grid grid-cols-2 gap-2">
        {coordinate("Lat", lat, 90, coerceLat(lat) !== null, text("latRange"))}
        {coordinate("Lng", lng, 180, coerceLng(lng) !== null, text("lngRange"))}
      </div>
    </>
  );
}
