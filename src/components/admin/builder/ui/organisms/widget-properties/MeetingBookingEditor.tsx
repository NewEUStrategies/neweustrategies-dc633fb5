// Organism: edytor widgetu "meeting-booking" (umawianie spotkań): terminy jednej
// osoby albo wszystkich osób przyjmujących spotkania na wydarzeniu.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { LookSection, PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import type { SchemaField } from "@/lib/builder/schemas";
import { meetingSlotsInput } from "@/lib/builder/meetingsQuery";
import { asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { EditorParts } from "../EditorParts";
import { ProfilePicker } from "./ProfilePicker";
import type { EditorProps } from "./shared";

export function MeetingBookingEditor({ c, lang, setContent }: EditorProps) {
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.meetingEditor.${key}`);
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={c} setContent={setContent} />
  );
  const event = asStr(c.mode) === "event";
  // Ta sama klamra, z której strona buduje zapytanie o terminy. Dostaje samo
  // `daysAhead`, żeby panel nie czytał kluczy trybu, którego nie pokazuje.
  const daysAhead = meetingSlotsInput({ daysAhead: c.daysAhead }).daysAhead;

  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          {field({ key: "accentColor", type: "color", label: text("accent") })}
        </LookSection>
      }
    >
      {field({
        key: "heading",
        type: "i18nText",
        label: text("heading"),
        placeholder: t("builder.meetingEditor.headingPh", { lng: lang }),
      })}
      {field({ key: "intro", type: "i18nText", label: text("intro"), rows: 2 })}
      <PropField label={text("source")} hint={text(event ? "sourceEventHint" : "sourceHostHint")}>
        <SegmentedControl
          label={text("source")}
          value={event ? "event" : "host"}
          options={[
            { value: "host", label: text("sourceHost") },
            { value: "event", label: text("sourceEvent") },
          ]}
          onChange={(mode) => setContent("mode", mode)}
        />
      </PropField>
      {event ? (
        field({ key: "eventId", type: "eventPicker", label: text("event") })
      ) : (
        <PropField label={text("host")}>
          <ProfilePicker
            value={asStr(c.hostUserId)}
            onPick={(profile) => setContent("hostUserId", profile.id)}
            onClear={() => setContent("hostUserId", "")}
          />
        </PropField>
      )}
      <PanelSection id="content.behaviour" title={text("behaviour")}>
        <PropField label={text("daysAhead")} inline>
          <ClampedNumberInput
            value={daysAhead}
            min={1}
            max={90}
            precision={0}
            onCommit={(next) => {
              if (next !== undefined && next !== daysAhead) setContent("daysAhead", next);
            }}
          />
        </PropField>
        {field({
          key: "allowHostManage",
          type: "bool",
          label: text("allowHostManage"),
          hint: text("allowHostManageHint"),
          default: true,
        })}
        {event
          ? field({ key: "showHost", type: "bool", label: text("showHost"), default: true })
          : null}
      </PanelSection>
    </EditorParts>
  );
}
