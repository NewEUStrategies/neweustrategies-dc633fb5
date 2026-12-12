import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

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
  sections?: DashboardSection[];
};

const DEFAULT_VIEW: DashboardView = { preset: "management" };

function readView(): DashboardView {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VIEW;
    const saved: { preset?: unknown; sections?: unknown } | null = JSON.parse(raw);
    const preset = PRESETS.find((id) => id === saved?.preset);
    if (!preset) return DEFAULT_VIEW;
    const savedSections = saved?.sections;
    const sections = Array.isArray(savedSections)
      ? SECTIONS.filter((section) => savedSections.includes(section))
      : undefined;
    return { preset, sections };
  } catch {
    return DEFAULT_VIEW;
  }
}

export function useDashboardView() {
  const [view, setView] = useState(readView);

  function updateView(next: DashboardView) {
    setView(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The selected view remains usable without local storage.
    }
  }

  return {
    preset: view.preset,
    sections: view.sections ?? PRESET_SECTIONS[view.preset],
    customized: view.sections !== undefined,
    updateView,
  };
}

export function DashboardViewControls({
  preset,
  sections,
  customized,
  updateView,
}: ReturnType<typeof useDashboardView>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label className="flex flex-wrap items-center gap-2 text-xs font-medium">
        <span>{t("adminDashboard.view.label")}</span>
        <select
          value={preset}
          onChange={(event) => {
            const next = PRESETS.find((id) => id === event.target.value);
            if (next) updateView({ preset: next });
          }}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
        >
          {PRESETS.map((id) => (
            <option key={id} value={id}>
              {t(`adminDashboard.view.${id}`)}
            </option>
          ))}
        </select>
      </label>

      <details className="text-xs">
        <summary className="w-fit cursor-pointer font-medium">
          {t("adminDashboard.view.chooseSections")}
        </summary>
        <fieldset className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border p-2">
          <legend className="sr-only">{t("adminDashboard.view.chooseSections")}</legend>
          {SECTIONS.map((section) => (
            <label key={section} className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={sections.includes(section)}
                onChange={(event) =>
                  updateView({
                    preset,
                    sections: event.target.checked
                      ? [...sections, section]
                      : sections.filter((current) => current !== section),
                  })
                }
              />
              {t(`adminDashboard.${section}.title`)}
            </label>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!customized}
            onClick={() => updateView({ preset })}
          >
            {t("adminDashboard.view.reset")}
          </Button>
        </fieldset>
      </details>
    </div>
  );
}
