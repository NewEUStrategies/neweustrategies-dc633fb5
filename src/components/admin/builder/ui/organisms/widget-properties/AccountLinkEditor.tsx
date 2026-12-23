// Editor for the "account-link" header widget.
// Lets editors design what shows up in the dropdown for guests, signed-in users,
// and staff. Supports: pages (from public.pages), profile presets, custom URLs,
// separators, and a dedicated logout entry. Bilingual labels + descriptions.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { LookSection, PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ACCOUNT_PRESETS,
  systemAccountMode,
} from "@/components/builder/organisms/widget-view/AccountMenuWidget";
import { supabase } from "@/integrations/supabase/client";
import { useAdminLang } from "@/lib/builder/labelsEn";
import type { SchemaField } from "@/lib/builder/schemas";
import { accountHref } from "@/lib/content-model/accountLinks";
import { asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { EditorParts } from "../EditorParts";
import { ItemFields } from "./SchemaItemList";
import { itemText, itemsOf, newItemId, saveItems, type EditorProps, type Item } from "./shared";

const SECTIONS = ["guest", "auth", "staff"] as const;
const KINDS = ["preset", "page", "custom", "separator", "logout"] as const;
type Section = (typeof SECTIONS)[number];
type Kind = (typeof KINDS)[number];

const SEC_KEY: Record<Section, string> = {
  guest: "secGuest",
  auth: "secAuth",
  staff: "secStaff",
};
const KIND_KEY: Record<Kind, string> = {
  preset: "kindPreset",
  page: "kindPage",
  custom: "kindCustom",
  separator: "kindSeparator",
  logout: "kindLogout",
};

/** Pozycji bez znanego typu menu nie rysuje, więc panel każe go wybrać. */
const kindOf = (item: Item) => KINDS.find((kind) => kind === item.kind);

/** Kolory panelu i wartość, którą pokazuje pole, gdy redakcja nic nie wybrała. */
const COLORS = [
  { key: "panelBg", label: "panelBg", fallback: "#ffffff" },
  { key: "panelText", label: "textColor", fallback: "#141414" },
  { key: "panelAccent", label: "accentCta", fallback: "#FA9346" },
] as const;

/** Nazwa robocza pozycji z własnym adresem - ta nie ma skąd wziąć nazwy. */
const DRAFT_LABEL = { pl: "Nowa pozycja", en: "New item" } as const;

/** Nazwa, którą pozycja dostaje sama. Pusta = strona i wylogowanie mają własną. */
function autoLabel(item: Item, language: "pl" | "en"): string {
  if (item.kind === "custom") return DRAFT_LABEL[language];
  if (item.kind !== "preset") return "";
  return ACCOUNT_PRESETS.find((p) => p.key === item.presetKey)?.[`label_${language}`] ?? "";
}

/** Zmiana celu pozycji. Nazwa nadana samoczynnie idzie za celem, wpisana ręcznie zostaje. */
function retarget(item: Item, patch: Partial<Item>): Item {
  const next: Item = { ...item, ...patch };
  for (const language of ["pl", "en"] as const) {
    const key = `label_${language}`;
    const current = asStr(item[key]);
    if (!current || current === DRAFT_LABEL[language] || current === autoLabel(item, language)) {
      next[key] = autoLabel(next, language);
    }
  }
  return next;
}

function newItem(section: Section): Item {
  return retarget(
    { id: newItemId("i"), section, kind: "preset", icon: "User" },
    { presetKey: "profile" },
  );
}

/**
 * Lista ma pozycje trzech menu naraz, a panel edytuje jedno. Zmienione menu
 * wchodzi w swoje dotychczasowe miejsca, więc pozostałe dwa zostają nietknięte.
 */
function mergeSection(all: readonly Item[], section: Section, next: readonly Item[]): Item[] {
  const queue = [...next];
  const kept = all.flatMap((item) => (item.section === section ? queue.splice(0, 1) : [item]));
  return [...kept, ...queue];
}

export function AccountLinkEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const text = (key: string, values?: Record<string, unknown>) =>
    t(`builder.accountLinkEditor.${key}`, { lang: lang.toUpperCase(), ...values });
  const items = itemsOf(c, "items");
  const [section, setSection] = useState<Section>("guest");
  const pages = usePublishedPages(useAdminLang());

  const kindName = (item: Item) => {
    const kind = kindOf(item);
    return kind ? text(KIND_KEY[kind]) : asStr(item.kind);
  };
  const textField = (key: string, label: string, placeholder?: string) => (
    <PropField label={text(label)}>
      <Input
        className="h-8 text-xs"
        value={asStr(c[key])}
        placeholder={placeholder}
        onChange={(e) => setContent(key, e.target.value)}
      />
    </PropField>
  );
  const addressField = (key: string, label: string, placeholder: string) => (
    <SchemaFieldControl
      field={{ key, type: "url", label: text(label), placeholder }}
      lang={lang}
      content={c}
      setContent={setContent}
    />
  );
  const sizeField = (
    key: string,
    label: string,
    fallback: number,
    min: number,
    max: number,
    step = 1,
  ) => (
    <PropField label={text(label)}>
      <ClampedNumberInput
        value={typeof c[key] === "number" ? c[key] : fallback}
        min={min}
        max={max}
        step={step}
        allowEmpty
        onCommit={(next) => setContent(key, next ?? fallback)}
      />
    </PropField>
  );

  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          <div className="grid grid-cols-2 gap-2">
            {sizeField("panelWidth", "width", 280, 160, 640, 10)}
            {sizeField("panelRadius", "radius", 12, 0, 48)}
          </div>
          {COLORS.map(({ key, label, fallback }) => (
            <PropField key={key} label={text(label)}>
              <AdminColorPicker
                value={asStr(c[key]) || fallback}
                onChange={(v) => setContent(key, v ?? fallback)}
                allowTransparent={false}
                allowReset={false}
              />
            </PropField>
          ))}
        </LookSection>
      }
    >
      <PropField label={text("section")}>
        <SegmentedControl
          label={text("section")}
          value={section}
          options={SECTIONS.map((value) => ({ value, label: text(SEC_KEY[value]) }))}
          onChange={setSection}
        />
      </PropField>
      <ItemList
        key={section}
        label={text("menuItems", { section: text(SEC_KEY[section]) })}
        items={items.filter((item) => item.section === section)}
        onChange={(next, change) => {
          const inSection = (item: Item) => item.section === section;
          saveItems("items", props)(mergeSection(items, section, next), (all) =>
            mergeSection(all, section, change(all.filter(inSection))),
          );
        }}
        titleOf={(item) => itemText(item, "label", lang) || kindName(item)}
        create={() => newItem(section)}
        duplicate={(item) => ({ ...item, id: newItemId("i") })}
      >
        {(item, change) => <MenuItem item={item} lang={lang} pages={pages} onChange={change} />}
      </ItemList>

      <PanelSection id="content.accountLink.texts" title={text("texts")}>
        {textField(`signin_${lang}`, "signinLabel")}
        {addressField("signinHref", "signinUrl", "/login")}
        {textField(`signup_${lang}`, "signupLabel")}
        {addressField("signupHref", "signupUrl", accountHref("signup"))}
        {textField(`panel_${lang}`, "panelLabel")}
        {textField(`logout_${lang}`, "logoutLabel")}
      </PanelSection>
    </EditorParts>
  );
}

interface Page {
  slug: string;
  title: string;
}

/** `null` = lista stron jeszcze nie przyszła, więc nie wiadomo, czego brakuje. */
function usePublishedPages(lang: "pl" | "en"): readonly Page[] | null {
  const [pages, setPages] = useState<Page[] | null>(null);
  useEffect(() => {
    void supabase
      .from("pages")
      .select("slug, title_pl, title_en")
      .eq("status", "published")
      .order("title_pl")
      .then(({ data, error }) => {
        if (error) return;
        setPages(
          // `title_en` bywa NULL-em: `String(null)` dawał na liście napis
          // „null" i blokował zapas na tytuł polski / adres.
          (data ?? []).map((p) => ({
            slug: asStr(p.slug),
            title:
              asStr(lang === "pl" ? p.title_pl : p.title_en) || asStr(p.title_pl) || asStr(p.slug),
          })),
        );
      });
  }, [lang]);
  return pages;
}

function MenuItem({
  item,
  lang,
  pages,
  onChange,
}: {
  item: Item;
  lang: "pl" | "en";
  pages: readonly Page[] | null;
  onChange: (next: (item: Item) => Item) => void;
}) {
  const { t } = useTranslation();
  const adminLang = useAdminLang();
  const text = (key: string, values?: Record<string, unknown>) =>
    t(`builder.accountLinkEditor.${key}`, values);
  const kind = kindOf(item);
  const preset = ACCOUNT_PRESETS.find((p) => p.key === item.presetKey);
  const slug = asStr(item.pageSlug);
  const systemMode = systemAccountMode(item);

  const fields: SchemaField[] = [];
  if (kind === "custom") {
    fields.push(
      {
        key: "customHref",
        type: "url",
        label: text("customUrl"),
        hint: systemMode ? text(`system_${systemMode}`) : undefined,
      },
      { key: "external", type: "bool", label: text("newTab") },
    );
  }
  if (kind !== "separator") {
    fields.push(
      { key: "label", type: "i18nText", label: text("label") },
      { key: "desc", type: "i18nText", label: text("desc"), rows: 2 },
      { key: "icon", type: "icon", label: text("icon") },
    );
  }

  return (
    <>
      <PropField label={text("itemType")}>
        <Select
          value={kind ?? ""}
          onValueChange={(next) =>
            onChange((current) =>
              retarget(current, {
                kind: next,
                ...(next === "preset" && !current.presetKey ? { presetKey: "profile" } : {}),
              }),
            )
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder={text("pickKind")} />
          </SelectTrigger>
          <SelectContent>
            {KINDS.map((value) => (
              <SelectItem key={value} value={value}>
                {text(KIND_KEY[value])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>

      {kind === "preset" ? (
        <PropField label={text("preset")}>
          <Select
            value={preset?.key ?? ""}
            onValueChange={(presetKey) => {
              const icon = ACCOUNT_PRESETS.find((p) => p.key === presetKey)?.icon;
              onChange((current) => retarget(current, { presetKey, icon: icon ?? current.icon }));
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={text("pickPreset")} />
            </SelectTrigger>
            <SelectContent>
              {ACCOUNT_PRESETS.map((p) => (
                <SelectItem key={p.key} value={p.key}>
                  {p[`label_${adminLang}`]}{" "}
                  <span className="text-muted-foreground">({p.href})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PropField>
      ) : null}

      {kind === "page" ? (
        <PropField label={text("page")}>
          <Select
            value={slug}
            onValueChange={(pageSlug) => onChange((current) => ({ ...current, pageSlug }))}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={text("pickPage")} />
            </SelectTrigger>
            <SelectContent>
              {pages?.length ? null : (
                <div className="px-3 py-2 text-xs text-muted-foreground">{text("noPages")}</div>
              )}
              {pages?.map((p) => (
                <SelectItem key={p.slug} value={p.slug}>
                  {p.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {pages && !pages.some((p) => p.slug === slug) ? (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {slug ? text("pageMissing", { page: slug }) : text("pageUnset")}
            </p>
          ) : null}
        </PropField>
      ) : null}

      <ItemFields item={item} onChange={onChange} lang={lang} fields={fields} />
    </>
  );
}
