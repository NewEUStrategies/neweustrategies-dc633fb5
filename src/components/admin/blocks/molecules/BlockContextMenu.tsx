// Menu prawego przycisku bloku. Montuje się dopiero po otwarciu, więc nie
// kosztuje nic przy pozostałych blokach dokumentu.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import "@/lib/i18n-editor-panel";
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import type { ElementAction } from "@/components/admin/editor-panel/types";
import { cn } from "@/lib/utils";
import type { BlockMenu } from "./blockMenu";

interface Props {
  label: string;
  /** Zmierzony rozmiar bloku, np. „960×120 px". */
  size: string;
  menu: BlockMenu;
}

export function BlockContextMenu({ label, size, menu }: Props) {
  const { t } = useTranslation();
  const actions = menu.actions();
  const safe = actions.filter((action) => !action.danger);
  const danger = actions.filter((action) => action.danger);
  const item = (action: ElementAction) => (
    <ContextMenuItem
      key={action.id}
      disabled={action.disabled}
      onSelect={action.onSelect}
      className={cn(action.danger && "text-destructive focus:text-destructive")}
    >
      <action.icon className="h-4 w-4" />
      {/* Pozycja menu nazywa to, co zrobi; stan przycisku niesie `aria-pressed`. */}
      {action.pressed ? t("editorPanel.actions.show") : action.label}
    </ContextMenuItem>
  );
  return (
    <>
      <ContextMenuLabel className="flex items-baseline justify-between gap-3 text-[12px]">
        {label}
        <span className="font-normal tabular-nums text-muted-foreground">{size}</span>
      </ContextMenuLabel>
      <ContextMenuSeparator />
      {menu.transforms.length > 0 ? (
        <ContextMenuSub>
          <ContextMenuSubTrigger>{t("blocks.transform.menuLabel")}</ContextMenuSubTrigger>
          <ContextMenuSubContent className="max-h-72 overflow-y-auto">
            {menu.transforms.map(({ type, label: name, icon: Icon }) => (
              <ContextMenuItem key={type} onSelect={() => menu.onTransform(type)}>
                <Icon className="h-4 w-4" />
                {name}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
      ) : null}
      {menu.variants.length > 1 ? (
        <ContextMenuSub>
          <ContextMenuSubTrigger>{t("blocks.actions.variant")}</ContextMenuSubTrigger>
          <ContextMenuSubContent className="max-h-72 overflow-y-auto">
            <ContextMenuRadioGroup value={menu.variant ?? ""} onValueChange={menu.onVariantChange}>
              {menu.variants.map((variant) => (
                <ContextMenuRadioItem key={variant.key} value={variant.key}>
                  {variant.label}
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
      ) : null}
      {safe.map(item)}
      <ContextMenuSeparator />
      {danger.map(item)}
    </>
  );
}
