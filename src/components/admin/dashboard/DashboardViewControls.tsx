import { useId, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const SECTIONS = ["traffic", "geo", "crm", "marketing", "audience", "content"] as const;
type DashboardSection = (typeof SECTIONS)[number];

const PRESETS = ["management", "editorial", "marketing", "sales"] as const;
type DashboardPreset = (typeof PRESETS)[number];

const PRESET_SECTIONS: Record<DashboardPreset, readonly DashboardSection[]> = {
  management: SECTIONS,
  editorial: ["traffic", "audience", "content"],
  marketing: ["traffic", "geo", "marketing", "audience"],
  sales: ["geo", "crm", "marketing"],
};

const STORAGE_KEY = "nes.admin.dashboard-view";
type DashboardView = {
  preset: DashboardPreset;
  layouts: Partial<Record<DashboardPreset, DashboardSection[]>>;
};

const DEFAULT_VIEW: DashboardView = { preset: "management", layouts: {} };

function parseSections(value: unknown): DashboardSection[] | undefined {
  return Array.isArray(value) ? SECTIONS.filter((section) => value.includes(section)) : undefined;
}

function readView(): DashboardView {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VIEW;
    const saved: {
      preset?: unknown;
      layouts?: Partial<Record<DashboardPreset, unknown>>;
      sections?: unknown;
    } | null = JSON.parse(raw);
    const preset = PRESETS.find((id) => id === saved?.preset) ?? DEFAULT_VIEW.preset;
    const layouts: DashboardView["layouts"] = {};
    for (const id of PRESETS) {
      const sections = parseSections(saved?.layouts?.[id]);
      if (sections) layouts[id] = sections;
    }
    // Older versions only saved an override for the selected preset.
    layouts[preset] ??= parseSections(saved?.sections);
    return { preset, layouts };
  } catch {
    return DEFAULT_VIEW;
  }
}

export function useDashboardView() {
  const [view, setView] = useState(readView);
  const { preset, layouts } = view;

  function save(next: DashboardView) {
    setView(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The selected view remains usable without local storage.
    }
  }

  return {
    preset,
    sections: layouts[preset] ?? PRESET_SECTIONS[preset],
    customized: layouts[preset] !== undefined,
    selectPreset: (next: DashboardPreset) => save({ preset: next, layouts }),
    setSections: (sections?: DashboardSection[]) => {
      const defaults = PRESET_SECTIONS[preset];
      const isDefault =
        sections?.length === defaults.length &&
        defaults.every((section) => sections.includes(section));
      save({ preset, layouts: { ...layouts, [preset]: isDefault ? undefined : sections } });
    },
  };
}

export function DashboardViewControls({
  preset,
  sections,
  customized,
  selectPreset,
  setSections,
}: ReturnType<typeof useDashboardView>) {
  const { t } = useTranslation();
  const id = useId();
  const presetsLabel = t("adminDashboard.view.label");
  const sectionsLabel = t("adminDashboard.view.chooseSections");

  return (
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-card p-3">
      <fieldset className="w-full min-w-0 sm:w-auto">
        <legend className="mb-1.5 text-xs font-medium text-muted-foreground">{presetsLabel}</legend>
        <div className="grid grid-cols-2 gap-1 sm:flex sm:flex-wrap">
          {PRESETS.map((value) => (
            <label key={value} className="relative cursor-pointer">
              <input
                type="radio"
                name={id}
                checked={value === preset}
                onChange={() => selectPreset(value)}
                className="peer sr-only"
              />
              <span className="flex min-h-10 items-center rounded-[6px] border border-transparent px-2.5 text-xs font-medium text-foreground hover:bg-muted peer-checked:border-border peer-checked:bg-muted peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                {t(`adminDashboard.view.${value}`)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 w-full justify-start sm:w-auto"
            aria-label={sectionsLabel}
            aria-describedby={`${id}-count`}
          >
            <SlidersHorizontal aria-hidden="true" />
            <span>{sectionsLabel}</span>
            <span id={`${id}-count`} className="ml-auto tabular-nums text-muted-foreground sm:ml-0">
              {sections.length}/{SECTIONS.length}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label={sectionsLabel}
          className="max-w-[calc(100vw-1.5rem)] p-3"
        >
          <fieldset>
            <legend className="pb-2 text-sm font-semibold">
              {t(`adminDashboard.view.${preset}`)}
            </legend>
            <div className="grid gap-0.5">
              {SECTIONS.map((section) => (
                <label
                  key={section}
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-muted"
                >
                  <input
                    type="checkbox"
                    checked={sections.includes(section)}
                    onChange={(event) =>
                      setSections(
                        event.target.checked
                          ? [...sections, section]
                          : sections.filter((current) => current !== section),
                      )
                    }
                    className="size-4 accent-primary focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  {t(`adminDashboard.${section}.title`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-2 border-t border-border pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!customized}
              onClick={() => setSections()}
            >
              {t("adminDashboard.view.reset")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
