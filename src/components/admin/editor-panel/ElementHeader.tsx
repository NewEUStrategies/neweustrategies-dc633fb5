// Nagłówek opcji zaznaczonego elementu: co jest zaznaczone, gdzie leży i co
// można z nim zrobić. Ten sam układ dla sekcji, kolumny, widgetu i bloku -
// dotąd część działań była tylko w menu prawego przycisku, a w edytorze bloków
// tylko na pasku nad blokiem.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ActionMenu } from "./ActionMenu";
import type { ElementAction, ElementCrumb, PanelIcon } from "./types";

interface Props {
  icon: PanelIcon;
  title: string;
  /** Fragment treści albo opis - pomaga odróżnić dwa elementy tego samego typu. */
  subtitle?: string;
  /** Elementy nadrzędne od najbardziej zewnętrznego. */
  crumbs?: readonly ElementCrumb[];
  actions?: readonly ElementAction[];
  /** Odznacza element i wraca do biblioteki. */
  onBack: () => void;
}

export function ElementHeader({
  icon: Icon,
  title,
  subtitle,
  crumbs = [],
  actions = [],
  onBack,
}: Props) {
  const { t } = useTranslation();
  const bar = actions.filter((action) => !action.overflow);
  const overflow = actions.filter((action) => action.overflow);

  return (
    <header className="shrink-0 space-y-1.5 px-3 pb-2 pt-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("editorPanel.options.toLibrary")}
          title={t("editorPanel.options.toLibrary")}
          className="editor-panel-icon-button -ml-1.5 shrink-0"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand/15">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate !text-[13px] !font-semibold !leading-tight" title={title}>
            {title}
          </h2>
          {subtitle ? (
            <p className="truncate !text-[11px] !leading-tight text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
      </div>

      {crumbs.length > 0 ? (
        <nav
          aria-label={t("editorPanel.options.path")}
          className="flex flex-wrap items-center gap-x-0.5"
        >
          {crumbs.map((crumb) => (
            <span key={crumb.id} className="inline-flex min-w-0 items-center text-[11px]">
              <button
                type="button"
                onClick={crumb.onSelect}
                className="min-h-6 max-w-40 truncate rounded-[6px] px-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-[11px]">{crumb.label}</span>
              </button>
              <ChevronRight aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />
            </span>
          ))}
          <span aria-current="true" className="truncate px-1 text-[11px]">
            {title}
          </span>
        </nav>
      ) : null}

      {actions.length > 0 ? (
        <div
          role="group"
          aria-label={t("editorPanel.options.actions")}
          className="flex items-center gap-0.5"
        >
          {bar.map((action) => (
            <Tooltip key={action.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={action.label}
                  aria-pressed={action.pressed}
                  disabled={action.disabled}
                  onClick={action.onSelect}
                  className={cn(
                    "editor-panel-icon-button",
                    action.pressed && "bg-muted text-foreground",
                    action.danger && "hover:!bg-destructive/10 hover:!text-destructive",
                  )}
                >
                  <action.icon className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{action.label}</TooltipContent>
            </Tooltip>
          ))}
          {overflow.length > 0 ? (
            <ActionMenu
              label={t("editorPanel.options.more")}
              actions={overflow}
              align="end"
              className="ml-auto"
            >
              <MoreHorizontal className="h-4 w-4" />
            </ActionMenu>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
