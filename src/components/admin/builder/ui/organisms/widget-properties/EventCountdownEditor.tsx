// Organism: edytor widgetów "event-countdown" i "event-countdown-card". Data
// celu jest z wydarzenia albo wpisana ręcznie. Karta ma te same pola, a do tego
// okładkę, uczestników i miejsce.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { LookSection, PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { DateInput } from "@/components/ui/date-input";
import type { SchemaField } from "@/lib/builder/schemas";
import { asOneOf, asStr } from "@/lib/content-model/contentValue";
import { instantFromWallClock, wallClockInZone } from "@/lib/events/timezone";
import { SITE_TIME_ZONE } from "@/lib/i18n/format";
import { getBool, getNum } from "@/components/builder/organisms/widget-view/frame";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { EditorParts } from "../EditorParts";
import type { EditorProps } from "./shared";

/** Rozmiary, które rysują `EventCountdownView` i `EventCountdownCardView`. */
const SIZES = ["md", "lg"] as const;

export function EventCountdownEditor({
  c,
  lang,
  setContent,
  card = false,
}: EditorProps & { card?: boolean }) {
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.eventCountdown.${key}`);
  /** Tekst, który strona rysuje przy pustym polu - w języku treści. */
  const drawn = (key: string) => t(`builder.eventCountdown.${key}`, { lng: lang });
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={c} setContent={setContent} />
  );

  const event = asStr(c.mode) === "event";

  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          <PropField label={text("size")}>
            <SegmentedControl
              label={text("size")}
              value={asOneOf(c.size, SIZES, "md")}
              options={SIZES.map((value) => ({ value, label: text(`size_${value}`) }))}
              onChange={(size) => setContent("size", size)}
            />
          </PropField>
          {field({ key: "showSeconds", type: "bool", label: text("showSeconds"), default: true })}
          {card
            ? field({
                key: "enableAnimations",
                type: "bool",
                label: text("animations"),
                hint: text("animationsHint"),
                default: true,
              })
            : null}
          {field({ key: "accentColor", type: "color", label: text("accent") })}
        </LookSection>
      }
    >
      <PropField label={text("source")}>
        <SegmentedControl
          label={text("source")}
          value={event ? "event" : "custom"}
          options={[
            { value: "custom", label: text("sourceCustom") },
            { value: "event", label: text("sourceEvent") },
          ]}
          onChange={(mode) => setContent("mode", mode)}
        />
      </PropField>
      {event ? (
        field({
          key: "eventId",
          type: "eventPicker",
          label: text("event"),
          hint: text("eventHint"),
        })
      ) : (
        <PropField label={text("date")} hint={text("dateHint")}>
          <DateInput
            type="datetime-local"
            value={wallClockInZone(asStr(c.targetAt), SITE_TIME_ZONE)}
            onChange={(e) =>
              setContent(
                "targetAt",
                instantFromWallClock(e.target.value, SITE_TIME_ZONE)?.iso ?? "",
              )
            }
            className="h-8 text-xs"
          />
        </PropField>
      )}
      {field({
        key: "title",
        type: "i18nText",
        label: text("title"),
        placeholder: drawn("titlePh"),
      })}
      {card
        ? field({
            key: "image",
            type: "image",
            label: text("image"),
            hint: event ? text("imageHint") : undefined,
          })
        : null}
      {field({
        key: "href",
        type: "url",
        label: text("link"),
        hint: event ? text("linkHint") : undefined,
      })}
      {field({
        key: "ctaLabel",
        type: "i18nText",
        label: text("cta"),
        placeholder: drawn("ctaPh"),
      })}

      <PanelSection id="content.countdown.phases" title={text("phases")}>
        {field({
          key: "doneText",
          type: "i18nText",
          label: text("liveText"),
          placeholder: drawn("livePh"),
        })}
        {card ? field({ key: "doneHint", type: "i18nText", label: text("liveHint") }) : null}
        {field({ key: "hideAfterEnd", type: "bool", label: text("hideAfterEnd"), default: false })}
        {getBool(c, "hideAfterEnd", false)
          ? null
          : field({
              key: "endedText",
              type: "i18nText",
              label: text("endedText"),
              hint: text(event ? "endHintEvent" : "endHintCustom"),
              placeholder: drawn("endedPlaceholder"),
            })}
      </PanelSection>

      {card ? (
        <PanelSection id="content.countdown.card" title={text("card")}>
          {field({
            key: "showCountdown",
            type: "bool",
            label: text("showCountdown"),
            default: true,
          })}
          {field({
            key: "showAttendees",
            type: "bool",
            label: text("showAttendees"),
            default: true,
          })}
          {getBool(c, "showAttendees", true) ? (
            <PropField
              label={text("attendees")}
              hint={event ? text("attendeesHint") : undefined}
              inline
            >
              <ClampedNumberInput
                value={Math.max(0, Math.round(getNum(c, "attendees", 0))) || undefined}
                min={0}
                precision={0}
                allowEmpty
                onCommit={(next) => setContent("attendees", next ?? 0)}
              />
            </PropField>
          ) : null}
          {field({
            key: "showLocation",
            type: "bool",
            label: text("showLocation"),
            default: true,
          })}
          {getBool(c, "showLocation", true)
            ? field({
                key: "location",
                type: "i18nText",
                label: text("location"),
                hint: event ? text("locationHint") : undefined,
              })
            : null}
        </PanelSection>
      ) : null}
    </EditorParts>
  );
}
