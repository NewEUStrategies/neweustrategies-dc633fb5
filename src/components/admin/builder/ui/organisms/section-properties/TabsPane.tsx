// Zakładki sekcji: lista zakładek, przydział kolumn i wygląd paska - tymi samymi
// polami, co widget „Zakładki". Kolumna bez przydziału jest widoczna w każdej.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { LookSection, SegmentedControl } from "@/components/admin/editor-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { SectionNode, SectionTabItem, SectionTabsConfig } from "@/lib/builder/types";
import { asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { ColorField } from "../../atoms/ColorField";
import { SchemaItemList } from "../widget-properties/SchemaItemList";
import { itemText, type Item } from "../widget-properties/shared";

const MAX_TABS = 10;
const EVERY_TAB = "__all__";

const VARIANTS = {
  underline: "vUnderline",
  "underline-thick": "vUnderlineThick",
  "underline-dot": "vUnderlineDot",
  "underline-gradient": "vUnderlineGradient",
  pills: "vPills",
  "pills-solid": "vPillsSolid",
  segmented: "vSegmented",
  "boxed-top": "vBoxedTop",
  bordered: "vBordered",
  ghost: "vGhost",
  minimal: "vMinimal",
} satisfies Record<NonNullable<SectionTabsConfig["variant"]>, string>;

const newTab = (number: number): SectionTabItem => ({
  id: `tab_${Math.random().toString(36).slice(2, 9)}`,
  label_pl: `Zakładka ${number}`,
  label_en: `Tab ${number}`,
});

/** Pozycja z listy pól; pusta ikona albo kolor to brak ustawienia. */
const tabOf = (item: Item): SectionTabItem => ({
  id: asStr(item.id),
  label_pl: asStr(item.label_pl),
  label_en: asStr(item.label_en),
  icon: asStr(item.icon) || undefined,
  color: asStr(item.color) || undefined,
});

const configOf = (section: SectionNode): SectionTabsConfig => ({
  enabled: false,
  ...section.tabs,
  items: section.tabs?.items ?? [],
});

export function TabsPane({
  section,
  lang,
  onChange,
}: {
  section: SectionNode;
  lang: "pl" | "en";
  onChange: (change: (section: SectionNode) => void) => void;
}) {
  const { t } = useTranslation();
  const text = (key: string, options?: Record<string, unknown>) =>
    t(`builder.tabsPane.${key}`, options);
  const config = configOf(section);
  const { items } = config;
  const children = section.children ?? [];

  const patch = (next: Partial<SectionTabsConfig>) =>
    onChange((s) => {
      s.tabs = { ...configOf(s), ...next };
    });

  const setEnabled = (enabled: boolean) =>
    onChange((s) => {
      const tabs = { ...configOf(s), enabled };
      if (enabled && tabs.items.length === 0) {
        tabs.items = [newTab(1), newTab(2)];
        tabs.defaultTabId = tabs.items[0].id;
        // Istniejące kolumny trafiają do pierwszej zakładki: bez przydziału
        // byłyby w każdej i włączenie niczego by nie zmieniło.
        for (const child of s.children ?? []) child.tabId ||= tabs.items[0].id;
      }
      s.tabs = tabs;
    });

  const setItems = (next: Item[]) =>
    onChange((s) => {
      const tabs = { ...configOf(s), items: next.map(tabOf) };
      const ids = new Set(tabs.items.map((tab) => tab.id));
      const first = tabs.items[0]?.id;
      if (tabs.defaultTabId && !ids.has(tabs.defaultTabId)) tabs.defaultTabId = first;
      // Kolumna usuniętej zakładki przechodzi do pierwszej - inaczej znikałaby ze strony.
      for (const child of s.children ?? []) {
        if (child.tabId && !ids.has(child.tabId)) child.tabId = first;
      }
      s.tabs = tabs;
    });

  const assign = (childId: string, tabId: string) =>
    onChange((s) => {
      const child = (s.children ?? []).find((candidate) => candidate.id === childId);
      if (child) child.tabId = tabId === EVERY_TAB ? undefined : tabId;
    });

  const tabOptions = items.map((tab, index) => (
    <SelectItem key={tab.id} value={tab.id}>
      {itemText({ ...tab }, "label", lang) || text("tabN", { n: index + 1 })}
    </SelectItem>
  ));

  return (
    <>
      <div className="space-y-3 border-b border-border p-3">
        <PropField label={text("enable")} hint={text("enableHint")} inline>
          <Switch checked={config.enabled} onCheckedChange={setEnabled} />
        </PropField>
        {config.enabled ? (
          <>
            <SchemaItemList
              label={text("list")}
              items={items.map((tab) => ({ ...tab }))}
              onChange={setItems}
              lang={lang}
              max={MAX_TABS}
              title="label"
              fields={() => [
                { key: "label", type: "i18nText", label: t("builder.tabsEditor.label") },
                { key: "icon", type: "icon", label: t("builder.tabsEditor.icon") },
                { key: "color", type: "color", label: text("tabColor") },
              ]}
              create={() => ({ ...newTab(items.length + 1) })}
              duplicate={(tab) => ({ ...tab, id: newTab(1).id })}
            />
            {items.length > 0 ? (
              <PropField label={text("defaultTab")}>
                <Select
                  value={config.defaultTabId ?? items[0].id}
                  onValueChange={(defaultTabId) => patch({ defaultTabId })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>{tabOptions}</SelectContent>
                </Select>
              </PropField>
            ) : null}
            <section className="space-y-2 pt-1" aria-label={text("childAssign")}>
              <h4>{text("childAssign")}</h4>
              {children.length === 0 ? (
                <p className="text-xs text-muted-foreground">{text("noColumns")}</p>
              ) : null}
              {children.map((child, index) => (
                <PropField
                  key={child.id}
                  label={text(child.kind === "column" ? "columnN" : "innerSecN", { n: index + 1 })}
                >
                  <Select
                    value={child.tabId || EVERY_TAB}
                    onValueChange={(tabId) => assign(child.id, tabId)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={EVERY_TAB}>{text("visibleAll")}</SelectItem>
                      {tabOptions}
                    </SelectContent>
                  </Select>
                </PropField>
              ))}
            </section>
          </>
        ) : null}
      </div>
      {config.enabled ? <TabsLook config={config} patch={patch} /> : null}
    </>
  );
}

function TabsLook({
  config,
  patch,
}: {
  config: SectionTabsConfig;
  patch: (next: Partial<SectionTabsConfig>) => void;
}) {
  const { t } = useTranslation();
  const choice = <V extends string>(
    label: string,
    value: V,
    options: Record<V, string>,
    onPick: (value: V) => void,
    hint?: string,
  ) => (
    <PropField label={label} hint={hint}>
      <SegmentedControl
        label={label}
        value={value}
        options={(Object.keys(options) as V[]).map((key) => ({
          value: key,
          label: t(`builder.${options[key]}`),
        }))}
        onChange={onPick}
      />
    </PropField>
  );
  const size = (key: "iconSize" | "fontSize", fallback: number, min: number, max: number) => (
    <PropField label={t(`builder.tabsPane.${key}`)} inline>
      <ClampedNumberInput
        value={config[key] ?? fallback}
        min={min}
        max={max}
        stepper
        allowEmpty
        className="w-24"
        onCommit={(next) => patch({ [key]: next })}
      />
    </PropField>
  );
  const orientation = config.orientation ?? "horizontal";
  return (
    <LookSection>
      <PropField label={t("builder.tabsPane.variant")}>
        <Select
          value={config.variant ?? "underline"}
          onValueChange={(variant) => patch({ variant: variant as SectionTabsConfig["variant"] })}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(VARIANTS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {t(`builder.tabsPane.${label}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      {choice(
        t("builder.tabsEditor.layout"),
        orientation,
        { horizontal: "tabsEditor.horizontal", vertical: "tabsEditor.vertical" },
        (next) => patch({ orientation: next }),
        t(`builder.tabsEditor.${orientation}Hint`),
      )}
      {orientation === "horizontal" ? (
        <>
          {choice(
            t("builder.tabsEditor.align"),
            config.align ?? "start",
            { start: "tabsEditor.left", center: "tabsEditor.center", end: "tabsEditor.right" },
            (align) => patch({ align }),
          )}
          {choice(
            t("builder.tabsPane.mobile"),
            config.mobileMode ?? "scroll",
            { scroll: "tabsPane.mobileScroll", wrap: "tabsPane.mobileWrap" },
            (mobileMode) => patch({ mobileMode }),
            t("builder.tabsPane.mobileHint"),
          )}
        </>
      ) : null}
      <PropField
        label={t("builder.tabsPane.accentColor")}
        hint={t("builder.tabsPane.accentColorHint")}
      >
        <ColorField
          value={config.accentColor}
          onChange={(accentColor) => patch({ accentColor: accentColor || undefined })}
          placeholder={t("builder.schemaField.colorInherits")}
        />
      </PropField>
      {size("fontSize", 14, 8, 48)}
      {size("iconSize", 16, 10, 32)}
      {choice(
        t("builder.tabsPane.iconPosition"),
        config.iconPosition ?? "left",
        { left: "tabsPane.iconBeside", top: "tabsPane.iconTop" },
        (iconPosition) => patch({ iconPosition }),
      )}
    </LookSection>
  );
}
