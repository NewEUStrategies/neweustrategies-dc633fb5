import { adminPageHead } from "@/lib/adminPageHead";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
// Edytor konfiguracji mobilnego drawera - tylko dla super_admina.
// Poziom trasy pod `/admin/*`, więc AdminShell + gate `useAuth` już działa;
// tu dokładamy dodatkowy client-side redirect dla nie-super-adminów.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { uiLang } from "@/lib/i18n/format";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureMobileDrawerI18n } from "@/lib/i18n-admin-mobile-drawer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Trash2, Save, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  DEFAULT_DRAWER_CONFIG,
  DRAWER_SECTIONS,
  NAV_ICONS,
  drawerConfigSchema,
  type DrawerConfig,
  type DrawerSection,
  type NavIcon,
  type NavItem,
} from "@/lib/mobileDrawer";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { useDraft } from "@/lib/admin/useSettings";
import { mobileDrawerConfigQueryOptions } from "@/lib/queries/mobileDrawer";
import { adminMobileDrawerConfigQueryOptions } from "@/lib/queries/mobileDrawerAdmin";
import { upsertMobileDrawerConfig } from "@/lib/mobileDrawer.functions";
import { RestoreDefaultsButton } from "@/components/admin/atoms/RestoreDefaultsButton";

export const Route = createFileRoute("/admin/super/mobile-drawer")({
  head: () =>
    adminPageHead(
      "Mobile navigation",
      "Configure mobile navigation and drawer content. New European Strategies administration.",
    ),
  component: MobileDrawerEditor,
});

const SECTION_LABELS: Record<
  DrawerSection,
  { pl: string; en: string; desc: { pl: string; en: string } }
> = {
  top_tools: {
    pl: "Narzędzia",
    en: "Tools",
    desc: { pl: "Wyszukiwarka, motyw, język", en: "Search, theme, language" },
  },
  account: {
    pl: "Moje konto",
    en: "My account",
    desc: { pl: "Logowanie / panel / wyloguj", en: "Sign in / dashboard / sign out" },
  },
  nav: {
    pl: "Nawigacja",
    en: "Navigation",
    desc: { pl: "Pozycje menu zdefiniowane poniżej", en: "Menu items defined below" },
  },
  builder: {
    pl: "Widgety z buildera",
    en: "Builder widgets",
    desc: {
      pl: "Zawartość zbudowana w Wygląd -> Nagłówek",
      en: "Content authored in Appearance -> Header",
    },
  },
};

function MobileDrawerEditor() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-mobile-drawer.ts.
  ensureMobileDrawerI18n();
  const navigate = useNavigate();
  const { isSuperAdmin, loading } = useAuth();
  const { t, i18n } = useTranslation();
  const uiLanguage = uiLang(i18n.language);

  useEffect(() => {
    if (!loading && !isSuperAdmin) navigate({ to: "/admin" });
  }, [loading, isSuperAdmin, navigate]);

  const query = useQuery({ ...adminMobileDrawerConfigQueryOptions, enabled: isSuperAdmin });
  const [config, setDraft] = useDraft(query.data);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const upsert = useServerFn(upsertMobileDrawerConfig);
  const queryClient = useQueryClient();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  if (!isSuperAdmin) return null;
  // Bez odczytu z bazy nie ma edytora: zapis domyślnych skasowałby menu.
  if (!config) return <SettingsLoadState reads={[query]} />;

  const setConfig = (change: (current: DrawerConfig) => DrawerConfig) =>
    setDraft((current) => current && change(current));

  const onSectionDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setConfig((cfg) => {
      const oldIndex = cfg.section_order.indexOf(active.id as DrawerSection);
      const newIndex = cfg.section_order.indexOf(over.id as DrawerSection);
      if (oldIndex < 0 || newIndex < 0) return cfg;
      return { ...cfg, section_order: arrayMove(cfg.section_order, oldIndex, newIndex) };
    });
  };

  const onNavDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setConfig((cfg) => {
      const oldIndex = cfg.nav_items.findIndex((i) => i.id === active.id);
      const newIndex = cfg.nav_items.findIndex((i) => i.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return cfg;
      return { ...cfg, nav_items: arrayMove(cfg.nav_items, oldIndex, newIndex) };
    });
  };

  const addNavItem = () => {
    const id = `nav-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setConfig((cfg) => ({
      ...cfg,
      nav_items: [
        ...cfg.nav_items,
        {
          id,
          label_pl: t("mobileDrawer.admin.newItem"),
          label_en: "New item",
          href: "/",
          icon: "link",
          enabled: true,
        },
      ],
    }));
  };

  const updateNavItem = (id: string, patch: Partial<NavItem>) => {
    setConfig((cfg) => ({
      ...cfg,
      nav_items: cfg.nav_items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }));
  };
  const removeNavItem = (id: string) => {
    setConfig((cfg) => ({ ...cfg, nav_items: cfg.nav_items.filter((i) => i.id !== id) }));
  };

  const resetDefaults = () => setDraft(DEFAULT_DRAWER_CONFIG);

  const handleSave = async () => {
    setMessage(null);
    const parsed = drawerConfigSchema.safeParse(config);
    if (!parsed.success) {
      setMessage({ kind: "err", text: parsed.error.issues.map((i) => i.message).join(", ") });
      return;
    }
    setSaving(true);
    try {
      const saved = await upsert({ data: parsed.data });
      setDraft(saved);
      queryClient.setQueryData(adminMobileDrawerConfigQueryOptions.queryKey, saved);
      queryClient.setQueryData(mobileDrawerConfigQueryOptions.queryKey, saved);
      setMessage({ kind: "ok", text: t("mobileDrawer.admin.saved") });
    } catch (e) {
      setMessage({
        kind: "err",
        text: e instanceof Error ? e.message : t("mobileDrawer.admin.saveError"),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title={t("mobileDrawer.admin.title")}
        description={t("mobileDrawer.admin.subtitle")}
        meta={
          <span className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-[11px] font-medium leading-none text-muted-foreground">
            {t("mobileDrawer.admin.badge")}
          </span>
        }
      />

      {/* Section order */}
      <section className="rounded-lg border border-border bg-card">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-bold uppercase tracking-wider">
            {t("mobileDrawer.admin.blockOrder")}
          </h2>
        </div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onSectionDragEnd}
        >
          <SortableContext items={config.section_order} strategy={verticalListSortingStrategy}>
            <ul className="divide-y divide-border">
              {config.section_order.map((section) => (
                <SortableSectionRow
                  key={section}
                  section={section}
                  label={SECTION_LABELS[section][uiLanguage]}
                  desc={SECTION_LABELS[section].desc[uiLanguage]}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {DRAWER_SECTIONS.some((s) => !config.section_order.includes(s)) && (
          <div className="p-3 border-t border-border bg-muted/30 text-xs">
            {t("mobileDrawer.admin.missingBlocks")}
            {DRAWER_SECTIONS.filter((s) => !config.section_order.includes(s)).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() =>
                  setConfig((cfg) => ({ ...cfg, section_order: [...cfg.section_order, s] }))
                }
                className="ml-2 underline"
              >
                + {SECTION_LABELS[s][uiLanguage]}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Top tools toggles */}
      <section className="rounded-lg border border-border bg-card">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-bold uppercase tracking-wider">
            {t("mobileDrawer.admin.topTools")}
          </h2>
        </div>
        <div className="p-4 flex flex-wrap gap-4">
          {(["search", "theme", "language"] as const).map((key) => (
            <label key={key} className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={config.top_tools[key]}
                onChange={(e) =>
                  setConfig((cfg) => ({
                    ...cfg,
                    top_tools: { ...cfg.top_tools, [key]: e.target.checked },
                  }))
                }
              />
              {key === "search" && t("mobileDrawer.admin.toolSearch")}
              {key === "theme" && t("mobileDrawer.admin.toolTheme")}
              {key === "language" && t("mobileDrawer.admin.toolLanguage")}
            </label>
          ))}
        </div>
      </section>

      {/* Nav items */}
      <section className="rounded-lg border border-border bg-card">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider">
            {t("mobileDrawer.admin.navItems")}
          </h2>
          <button
            type="button"
            onClick={addNavItem}
            disabled={config.nav_items.length >= 20}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {t("mobileDrawer.admin.add")}
          </button>
        </div>
        {config.nav_items.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            {t("mobileDrawer.admin.navEmpty")}
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onNavDragEnd}>
            <SortableContext
              items={config.nav_items.map((i) => i.id)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="divide-y divide-border">
                {config.nav_items.map((item) => (
                  <SortableNavRow
                    key={item.id}
                    item={item}
                    onChange={(patch) => updateNavItem(item.id, patch)}
                    onRemove={() => removeNavItem(item.id)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </section>

      {/* Actions */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {t("mobileDrawer.admin.save")}
        </button>
        <RestoreDefaultsButton
          onRestore={resetDefaults}
          label={t("mobileDrawer.admin.resetDefaults")}
          className="h-10 px-4"
        />
        {message && (
          <span
            role="status"
            className={`text-sm ${message.kind === "ok" ? "text-emerald-600" : "text-destructive"}`}
          >
            {message.text}
          </span>
        )}
      </div>
    </div>
  );
}

function SortableSectionRow({
  section,
  label,
  desc,
}: {
  section: DrawerSection;
  label: string;
  desc: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };
  return (
    <li ref={setNodeRef} style={style} className="flex items-center gap-3 p-3 bg-background">
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground"
        aria-label="Drag"
      >
        <GripVertical className="w-4 h-4" />
      </button>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
    </li>
  );
}

function SortableNavRow({
  item,
  onChange,
  onRemove,
}: {
  item: NavItem;
  onChange: (patch: Partial<NavItem>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };
  const { t } = useTranslation();
  const inputCls =
    "w-full h-9 px-2 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring";
  return (
    <li ref={setNodeRef} style={style} className="p-3 bg-background">
      <div className="flex items-start gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="mt-2 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground"
          aria-label="Drag"
        >
          <GripVertical className="w-4 h-4" />
        </button>
        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-2">
          <label className="text-xs">
            {t("mobileDrawer.admin.labelPl")}
            <input
              className={inputCls}
              value={item.label_pl}
              onChange={(e) => onChange({ label_pl: e.target.value })}
              maxLength={80}
            />
          </label>
          <label className="text-xs">
            {t("mobileDrawer.admin.labelEn")}
            <input
              className={inputCls}
              value={item.label_en}
              onChange={(e) => onChange({ label_en: e.target.value })}
              maxLength={80}
            />
          </label>
          <label className="text-xs md:col-span-2">
            {t("mobileDrawer.admin.url")}
            <input
              className={inputCls}
              value={item.href}
              onChange={(e) => onChange({ href: e.target.value })}
              maxLength={500}
              placeholder="/blog"
            />
          </label>
          <label className="text-xs">
            {t("mobileDrawer.admin.icon")}
            <AdminSelect
              className={inputCls}
              value={item.icon}
              onChange={(e) => onChange({ icon: e.target.value as NavIcon })}
            >
              {NAV_ICONS.map((icon) => (
                <option key={icon} value={icon}>
                  {icon}
                </option>
              ))}
            </AdminSelect>
          </label>
          <label className="text-xs inline-flex items-center gap-2 mt-4">
            <input
              type="checkbox"
              checked={item.enabled}
              onChange={(e) => onChange({ enabled: e.target.checked })}
            />
            {t("mobileDrawer.admin.enabled")}
          </label>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("mobileDrawer.admin.remove")}
          className="mt-1 inline-flex items-center justify-center h-8 w-8 rounded-md border border-border text-destructive hover:bg-destructive/10 transition"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </li>
  );
}
