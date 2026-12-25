// Zakładki opcji elementu: „Treść / Styl / Zaawansowane" (kontenery zaczynają
// od „Układu"). Ten sam wygląd i kolejność w obu edytorach; pasek zakładek
// stoi, przewija się tylko ich treść.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { OptionTab } from "./types";

interface Props {
  tabs: readonly OptionTab[];
  value: string;
  onValueChange: (id: string) => void;
  /** Treść nad zakładkami, wspólna dla wszystkich (np. informacja o widgecie globalnym). */
  notice?: ReactNode;
  className?: string;
}

export function OptionTabs({ tabs, value, onValueChange, notice, className }: Props) {
  const { t } = useTranslation();
  // Zakładka zapamiętana przy poprzednim elemencie może nie istnieć dla tego.
  const active = tabs.some((tab) => tab.id === value) ? value : (tabs[0]?.id ?? "");
  return (
    <Tabs
      value={active}
      onValueChange={onValueChange}
      className={cn("flex min-h-0 flex-1 flex-col", className)}
    >
      {notice ? <div className="shrink-0 px-3 pb-2">{notice}</div> : null}
      <TabsList
        aria-label={t("editorPanel.options.tabs")}
        className="h-9 shrink-0 gap-0 rounded-none border-b border-border bg-transparent p-0 px-1.5"
      >
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className="editor-panel-option-tab flex-auto rounded-none px-2 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:ring-0"
          >
            <span className="text-[12px]">{tab.label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent
          key={tab.id}
          value={tab.id}
          className="editor-panel-options mt-0 min-h-0 flex-1 overflow-y-auto"
        >
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
