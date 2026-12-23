// Editor for the "account-link" header widget.
// Lets editors design what shows up in the dropdown for guests, signed-in users,
// and staff. Supports: pages (from public.pages), profile presets, custom URLs,
// separators, and a dedicated logout entry. Bilingual labels + descriptions.
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toJson } from "@/lib/builder/types";
import type { WidgetNode, Json } from "@/lib/builder/types";
import { PropField, ItemFrame } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { ListShell } from "./ListShell";
import { itemsOf, type Item } from "./shared";
import {
  ACCOUNT_PRESETS,
  systemAccountMode,
} from "@/components/builder/organisms/widget-view/AccountMenuWidget";
import { accountHref } from "@/lib/content-model/accountLinks";
import { supabase } from "@/integrations/supabase/client";
import { ChevronUp, ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}

type Section = "guest" | "auth" | "staff";
type Kind = "preset" | "page" | "custom" | "separator" | "logout";

const SECTIONS: Section[] = ["guest", "auth", "staff"];
const KINDS: Kind[] = ["preset", "page", "custom", "separator", "logout"];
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

/** Nazwa robocza pozycji z własnym adresem - ta nie ma skąd wziąć nazwy. */
const DRAFT_LABEL = { pl: "Nowa pozycja", en: "New item" } as const;

/** Nazwa, którą pozycja dostaje sama. Pusta = strona i wylogowanie mają własną. */
function autoLabel(item: Item, language: "pl" | "en"): string {
  if (item.kind === "custom") return DRAFT_LABEL[language];
  if (item.kind !== "preset") return "";
  return ACCOUNT_PRESETS.find((p) => p.key === item.presetKey)?.[`label_${language}`] ?? "";
}

/** Zmiana celu pozycji. Nazwa nadana samoczynnie idzie za celem, wpisana ręcznie zostaje. */
function retarget(item: Item, patch: Partial<Item>): Partial<Item> {
  const next: Item = { ...item, ...patch };
  const labels: Partial<Item> = {};
  for (const language of ["pl", "en"] as const) {
    const key = `label_${language}`;
    const current = readStr(item[key]);
    if (!current || current === DRAFT_LABEL[language] || current === autoLabel(item, language)) {
      labels[key] = autoLabel(next, language);
    }
  }
  return { ...patch, ...labels };
}

function newItem(section: Section): Item {
  const item: Item = {
    id: `i_${Math.random().toString(36).slice(2, 8)}`,
    section,
    kind: "preset",
    presetKey: "profile",
    icon: "User",
  };
  return { ...item, label_pl: autoLabel(item, "pl"), label_en: autoLabel(item, "en") };
}

function readStr(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export function AccountLinkEditor({ c, lang, setContent }: Props) {
  const { t } = useTranslation();
  const secLabel = (v: Section) => t(`builder.accountLinkEditor.${SEC_KEY[v]}`);
  const kindLabel = (v: Kind) => t(`builder.accountLinkEditor.${KIND_KEY[v]}`);
  const items = itemsOf(c, "items");
  const update = (next: Item[]) => setContent("items", toJson(next));
  /** `null` = lista stron jeszcze nie przyszła, więc nie wiadomo, czego brakuje. */
  const [loadedPages, setPages] = useState<Array<{ slug: string; title: string }> | null>(null);
  const pages = loadedPages ?? [];
  const [section, setSection] = useState<Section>("guest");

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
            slug: readStr(p.slug),
            title:
              readStr(lang === "pl" ? p.title_pl : p.title_en) ||
              readStr(p.title_pl) ||
              readStr(p.slug),
          })),
        );
      });
  }, [lang]);

  const sectionItems = items.filter((it) => it.section === section);

  const move = (idx: number, dir: -1 | 1) => {
    // operate within visible section ordering
    const visible = items.map((it, i) => ({ it, i })).filter(({ it }) => it.section === section);
    const at = visible[idx];
    const swap = visible[idx + dir];
    if (!at || !swap) return;
    const next = items.slice();
    [next[at.i], next[swap.i]] = [next[swap.i], next[at.i]];
    update(next);
  };

  const replaceAt = (globalIdx: number, patch: Partial<Item>) => {
    update(items.map((x, j) => (j === globalIdx ? { ...x, ...patch } : x)));
  };

  return (
    <div className="space-y-4">
      {/* Panel style + header presets */}
      <div className="rounded-md border border-border/60 p-3 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("builder.accountLinkEditor.appearance")}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.accountLinkEditor.width")}>
            <ClampedNumberInput
              value={typeof c.panelWidth === "number" ? c.panelWidth : 280}
              min={160}
              max={640}
              step={10}
              allowEmpty
              onCommit={(next) => setContent("panelWidth", next ?? 280)}
            />
          </PropField>
          <PropField label={t("builder.accountLinkEditor.radius")}>
            <ClampedNumberInput
              value={typeof c.panelRadius === "number" ? c.panelRadius : 12}
              min={0}
              max={48}
              allowEmpty
              onCommit={(next) => setContent("panelRadius", next ?? 12)}
            />
          </PropField>
          <PropField label={t("builder.accountLinkEditor.panelBg")}>
            <AdminColorPicker
              value={readStr(c.panelBg) || "#ffffff"}
              onChange={(v) => setContent("panelBg", v ?? "#ffffff")}
              allowTransparent={false}
              allowReset={false}
            />
          </PropField>
          <PropField label={t("builder.accountLinkEditor.textColor")}>
            <AdminColorPicker
              value={readStr(c.panelText) || "#141414"}
              onChange={(v) => setContent("panelText", v ?? "#141414")}
              allowTransparent={false}
              allowReset={false}
            />
          </PropField>
          <PropField label={t("builder.accountLinkEditor.accentCta")}>
            <AdminColorPicker
              value={readStr(c.panelAccent) || "#FA9346"}
              onChange={(v) => setContent("panelAccent", v ?? "#FA9346")}
              allowTransparent={false}
              allowReset={false}
            />
          </PropField>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PropField
            label={t("builder.accountLinkEditor.signinLabel", { lang: lang.toUpperCase() })}
          >
            <Input
              className="h-8 text-xs"
              value={readStr(c[`signin_${lang}`])}
              onChange={(e) => setContent(`signin_${lang}`, e.target.value)}
            />
          </PropField>
          <PropField
            label={t("builder.accountLinkEditor.signupLabel", { lang: lang.toUpperCase() })}
          >
            <Input
              className="h-8 text-xs"
              value={readStr(c[`signup_${lang}`])}
              onChange={(e) => setContent(`signup_${lang}`, e.target.value)}
            />
          </PropField>
          <PropField label={t("builder.accountLinkEditor.signinUrl")}>
            <Input
              className="h-8 text-xs"
              value={readStr(c.signinHref)}
              placeholder="/login"
              onChange={(e) => setContent("signinHref", e.target.value)}
            />
          </PropField>
          <PropField label={t("builder.accountLinkEditor.signupUrl")}>
            <Input
              className="h-8 text-xs"
              value={readStr(c.signupHref)}
              placeholder={accountHref("signup")}
              onChange={(e) => setContent("signupHref", e.target.value)}
            />
          </PropField>
          {/* Oba klucze byly konsumowane przez renderer, ale nie mialy tu
              kontrolki - dalo sie je ustawic wylacznie recznie w JSON. */}
          <PropField
            label={t("builder.accountLinkEditor.panelLabel", { lang: lang.toUpperCase() })}
          >
            <Input
              className="h-8 text-xs"
              value={readStr(c[`panel_${lang}`])}
              onChange={(e) => setContent(`panel_${lang}`, e.target.value)}
            />
          </PropField>
          <PropField
            label={t("builder.accountLinkEditor.logoutLabel", { lang: lang.toUpperCase() })}
          >
            <Input
              className="h-8 text-xs"
              value={readStr(c[`logout_${lang}`])}
              onChange={(e) => setContent(`logout_${lang}`, e.target.value)}
            />
          </PropField>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Label className="text-xs">{t("builder.accountLinkEditor.section")}</Label>
        <Select value={section} onValueChange={(v) => setSection(v as Section)}>
          <SelectTrigger className="h-8 w-[200px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SECTIONS.map((s) => (
              <SelectItem key={s} value={s}>
                {secLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <ListShell
        title={t("builder.accountLinkEditor.menuItems", { section: secLabel(section) })}
        items={sectionItems}
        onAdd={() => update([...items, newItem(section)])}
      >
        <div className="space-y-2">
          {sectionItems.map((it, visIdx) => {
            const globalIdx = items.indexOf(it);
            const kind = (typeof it.kind === "string" ? it.kind : "preset") as Kind;
            return (
              <ItemFrame
                key={globalIdx}
                title={t("builder.accountLinkEditor.itemTitle", {
                  n: visIdx + 1,
                  kind: KINDS.includes(kind) ? kindLabel(kind) : kind,
                })}
                onRemove={() => update(items.filter((_, j) => j !== globalIdx))}
              >
                <div className="flex items-center gap-1 mb-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0"
                    disabled={visIdx === 0}
                    onClick={() => move(visIdx, -1)}
                  >
                    <ChevronUp className="w-3 h-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0"
                    disabled={visIdx === sectionItems.length - 1}
                    onClick={() => move(visIdx, 1)}
                  >
                    <ChevronDown className="w-3 h-3" />
                  </Button>
                </div>

                <PropField label={t("builder.accountLinkEditor.itemType")}>
                  <Select
                    value={kind}
                    onValueChange={(v) =>
                      replaceAt(
                        globalIdx,
                        retarget(it, {
                          kind: v,
                          ...(v === "preset" && !it.presetKey ? { presetKey: "profile" } : {}),
                        }),
                      )
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KINDS.map((k) => (
                        <SelectItem key={k} value={k}>
                          {kindLabel(k)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </PropField>

                {kind === "preset" && (
                  <PropField label={t("builder.accountLinkEditor.preset")}>
                    <Select
                      value={readStr(it.presetKey) || "profile"}
                      onValueChange={(v) => {
                        const p = ACCOUNT_PRESETS.find((x) => x.key === v);
                        replaceAt(
                          globalIdx,
                          retarget(it, { presetKey: v, icon: p?.icon ?? it.icon }),
                        );
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACCOUNT_PRESETS.map((p) => (
                          <SelectItem key={p.key} value={p.key}>
                            {lang === "pl" ? p.label_pl : p.label_en}{" "}
                            <span className="text-muted-foreground">({p.href})</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </PropField>
                )}

                {kind === "page" && (
                  <PropField label={t("builder.accountLinkEditor.page")}>
                    <Select
                      value={readStr(it.pageSlug)}
                      onValueChange={(v) => replaceAt(globalIdx, { pageSlug: v })}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder={t("builder.accountLinkEditor.pickPage")} />
                      </SelectTrigger>
                      <SelectContent>
                        {pages.length === 0 && (
                          <div className="px-3 py-2 text-xs text-muted-foreground">
                            {t("builder.accountLinkEditor.noPages")}
                          </div>
                        )}
                        {pages.map((p) => (
                          <SelectItem key={p.slug} value={p.slug}>
                            {p.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {loadedPages && !pages.some((p) => p.slug === it.pageSlug) ? (
                      <p role="alert" className="mt-1 text-xs text-destructive">
                        {readStr(it.pageSlug)
                          ? t("builder.accountLinkEditor.pageMissing", { page: it.pageSlug })
                          : t("builder.accountLinkEditor.pageUnset")}
                      </p>
                    ) : null}
                  </PropField>
                )}

                {kind === "custom" && (
                  <>
                    <PropField label={t("builder.accountLinkEditor.customUrl")}>
                      <Input
                        className="h-8 text-xs"
                        value={readStr(it.customHref)}
                        onChange={(e) => replaceAt(globalIdx, { customHref: e.target.value })}
                      />
                      {systemAccountMode(it) ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t(`builder.accountLinkEditor.system_${systemAccountMode(it)}`)}
                        </p>
                      ) : null}
                    </PropField>
                    <PropField label={t("builder.accountLinkEditor.newTab")}>
                      <input
                        type="checkbox"
                        checked={!!it.external}
                        onChange={(e) => replaceAt(globalIdx, { external: e.target.checked })}
                      />
                    </PropField>
                  </>
                )}

                {kind !== "separator" && (
                  <>
                    <PropField label={t("builder.accountLinkEditor.icon")}>
                      <Input
                        className="h-8 text-xs"
                        placeholder={t("builder.accountLinkEditor.iconPh")}
                        value={readStr(it.icon)}
                        onChange={(e) => replaceAt(globalIdx, { icon: e.target.value })}
                      />
                    </PropField>
                    <PropField
                      label={t("builder.accountLinkEditor.label", { lang: lang.toUpperCase() })}
                    >
                      <Input
                        className="h-8 text-xs"
                        value={readStr(it[`label_${lang}`])}
                        onChange={(e) =>
                          replaceAt(globalIdx, { [`label_${lang}`]: e.target.value })
                        }
                      />
                    </PropField>
                    <PropField
                      label={t("builder.accountLinkEditor.desc", { lang: lang.toUpperCase() })}
                    >
                      <Textarea
                        rows={2}
                        className="text-xs"
                        value={readStr(it[`desc_${lang}`])}
                        onChange={(e) => replaceAt(globalIdx, { [`desc_${lang}`]: e.target.value })}
                      />
                    </PropField>
                  </>
                )}
              </ItemFrame>
            );
          })}
        </div>
      </ListShell>
    </div>
  );
}
