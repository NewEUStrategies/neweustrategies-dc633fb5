// Organism: edytor widgetu "event-schedule": dni, w dniu sesje, w sesji
// prelegenci (a w przerwie także sponsorzy). Prelegent bywa wpisany ręcznie albo
// podpięty pod profil platformy (userId; strona bierze wtedy żywe dane, a wpis
// ręczny zostaje zapasem).
//
// Pusty prelegent i pusty sponsor zostają na liście w panelu, choć strona ich
// nie rysuje (`parseScheduleDays`) - inaczej znikałyby zaraz po dodaniu.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { DateInput } from "@/components/ui/date-input";
import { TimeInput } from "@/components/ui/time-input";
import type { SchemaField } from "@/lib/builder/schemas";
import { asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { ProfilePicker } from "./ProfilePicker";
import { ItemFields, SchemaItemList } from "./SchemaItemList";
import {
  itemText,
  itemsOf,
  newItemId,
  saveItems,
  saveNestedItems,
  type EditorProps,
  type Item,
} from "./shared";

interface ItemEditorProps {
  item: Item;
  onChange: (next: (item: Item) => Item) => void;
  lang: "pl" | "en";
}

function useTexts() {
  const { t } = useTranslation();
  return (key: string) => t(`builder.scheduleEditor.${key}`);
}

export function EventScheduleEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const text = useTexts();
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={c} setContent={setContent} />
  );
  const days = itemsOf(c, "days");

  // Tak samo jak widok (`getNum(c, "columns", 2)`, potem <= 1 -> 1, reszta -> 2):
  // napis "1" ze starszej treści widok czyta jako brak (2 kolumny), więc panel
  // nie może pokazywać jednej kolumny, a liczba spoza listy - pustej listy.
  const columns = typeof c.columns === "number" && c.columns <= 1 ? "1" : "2";

  return (
    <div className="space-y-3">
      {field({
        key: "heading",
        type: "i18nText",
        label: text("heading"),
        placeholder: text("headingPh"),
      })}
      {field({ key: "intro", type: "i18nText", label: text("intro"), rows: 2 })}
      <ItemList
        label={text("days")}
        items={days}
        onChange={saveItems("days", props)}
        titleOf={(day) => itemText(day, "label", lang)}
        create={() => ({
          id: newItemId("day"),
          label_pl: `Dzień ${days.length + 1}`,
          label_en: `Day ${days.length + 1}`,
          date: "",
          sessions: [],
        })}
        duplicate={(day) => ({ ...day, id: newItemId("day") })}
      >
        {(day, change) => <DayFields item={day} onChange={change} lang={lang} />}
      </ItemList>
      <PanelSection id="content.behaviour" title={text("behaviour")}>
        {field({ key: "showDayTabs", type: "bool", label: text("dayTabs"), default: true })}
        {field({
          key: "openProfile",
          type: "bool",
          label: text("openProfile"),
          hint: text("openProfileHint"),
          default: true,
        })}
      </PanelSection>
      <PanelSection id="content.appearance" title={text("appearance")}>
        <PropField label={text("columns")}>
          <SegmentedControl
            label={text("columns")}
            value={columns}
            options={[
              { value: "1", label: text("columnsOne") },
              { value: "2", label: text("columnsTwo") },
            ]}
            onChange={(value) => setContent("columns", Number(value))}
          />
        </PropField>
        {field({ key: "accentColor", type: "color", label: text("accent") })}
      </PanelSection>
    </div>
  );
}

function DayFields({ item: day, onChange, lang }: ItemEditorProps) {
  const text = useTexts();
  return (
    <>
      <ItemFields
        item={day}
        onChange={onChange}
        lang={lang}
        fields={[{ key: "label", type: "i18nText", label: text("dayLabel") }]}
      />
      <PropField label={text("date")}>
        <DateInput
          type="date"
          value={asStr(day.date)}
          onChange={(e) => {
            const date = e.target.value;
            onChange((current) => ({ ...current, date }));
          }}
          className="h-8 text-xs"
        />
      </PropField>
      <ItemList
        label={text("sessions")}
        items={itemsOf(day, "sessions")}
        onChange={saveNestedItems("sessions", onChange)}
        titleOf={(session) =>
          [
            asStr(session.timeStart),
            itemText(session, "title", lang) || (session.kind === "break" ? text("break") : ""),
          ]
            .filter(Boolean)
            .join(" ")
        }
        create={() => ({
          id: newItemId("ses"),
          timeStart: "",
          timeEnd: "",
          kind: "session",
          title_pl: "",
          title_en: "",
          description_pl: "",
          description_en: "",
          room: "",
          href: "",
          speakers: [],
          sponsors: [],
        })}
        duplicate={(session) => ({ ...session, id: newItemId("ses") })}
      >
        {(session, change) => <SessionFields item={session} onChange={change} lang={lang} />}
      </ItemList>
    </>
  );
}

function SessionFields({ item: session, onChange, lang }: ItemEditorProps) {
  const text = useTexts();
  const kind = session.kind === "break" ? "break" : "session";
  const time = (key: "timeStart" | "timeEnd", label: string) => (
    <PropField label={text(label)}>
      <TimeInput
        type="time"
        value={asStr(session[key])}
        onChange={(e) => {
          const value = e.target.value;
          onChange((current) => ({ ...current, [key]: value }));
        }}
        className="h-8 text-xs"
      />
    </PropField>
  );
  return (
    <>
      <PropField label={text("kind")}>
        <SegmentedControl
          label={text("kind")}
          value={kind}
          options={[
            { value: "session", label: text("session") },
            { value: "break", label: text("break") },
          ]}
          onChange={(value) => onChange((current) => ({ ...current, kind: value }))}
        />
      </PropField>
      <div className="grid grid-cols-2 gap-2">
        {time("timeStart", "from")}
        {time("timeEnd", "to")}
      </div>
      <ItemFields
        item={session}
        onChange={onChange}
        lang={lang}
        fields={[
          { key: "title", type: "i18nText", label: text("title") },
          { key: "description", type: "i18nText", label: text("description"), rows: 2 },
          { key: "room", type: "text", label: text("room") },
          { key: "href", type: "url", label: text("sessionLink") },
        ]}
      />
      <ItemList
        label={text("speakers")}
        items={itemsOf(session, "speakers")}
        onChange={saveNestedItems("speakers", onChange)}
        titleOf={(speaker) => asStr(speaker.name)}
        create={() => ({
          id: newItemId("sp"),
          userId: "",
          name: "",
          role_pl: "",
          role_en: "",
          photo: "",
        })}
      >
        {(speaker, change) => <SpeakerFields item={speaker} onChange={change} lang={lang} />}
      </ItemList>
      {kind === "break" ? (
        <SchemaItemList
          label={text("breakSponsors")}
          items={itemsOf(session, "sponsors")}
          onChange={saveNestedItems("sponsors", onChange)}
          lang={lang}
          title="name"
          fields={() => [
            { key: "name", type: "text", label: text("name") },
            { key: "logo", type: "image", label: text("logo") },
            { key: "url", type: "url", label: text("link") },
          ]}
          create={() => ({ id: newItemId("spn"), name: "", logo: "", url: "" })}
          duplicate={(sponsor) => ({ ...sponsor, id: newItemId("spn") })}
        />
      ) : null}
    </>
  );
}

function SpeakerFields({ item: speaker, onChange, lang }: ItemEditorProps) {
  const text = useTexts();
  return (
    <>
      <PropField label={text("profile")} hint={text("profileHint")}>
        <ProfilePicker
          value={asStr(speaker.userId)}
          lang={lang}
          onPick={(hit) =>
            onChange((current) => ({
              ...current,
              userId: hit.id,
              name: asStr(current.name) || hit.display_name || "",
              photo: asStr(current.photo) || hit.avatar_url || "",
            }))
          }
          onClear={() => onChange((current) => ({ ...current, userId: "" }))}
        />
      </PropField>
      <ItemFields
        item={speaker}
        onChange={onChange}
        lang={lang}
        fields={[
          { key: "name", type: "text", label: text("speakerName") },
          { key: "role", type: "i18nText", label: text("role") },
          { key: "photo", type: "image", label: text("photo") },
        ]}
      />
    </>
  );
}
