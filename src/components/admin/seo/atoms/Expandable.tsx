// Atomy: rozwijane fragmenty ekranów SEO na wspólnym akordeonie platformy -
// jedna strzałka, jeden ruch i jedna obsługa klawiatury w całym panelu.
import type { ReactNode } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

/** Karta w `Accordion`: `header` widać zawsze, `children` po rozwinięciu. */
export function ExpandableCard({
  value,
  header,
  children,
}: {
  value: string;
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <AccordionItem
      value={value}
      className="rounded-[6px] border border-border bg-card transition-colors hover:border-foreground/30"
    >
      <AccordionTrigger className="gap-2.5 px-3 py-2.5 font-normal hover:no-underline">
        {header}
      </AccordionTrigger>
      <AccordionContent className="border-t border-border p-3 text-xs leading-relaxed text-foreground">
        {children}
      </AccordionContent>
    </AccordionItem>
  );
}

/** Drobne „pokaż więcej" pod treścią. */
export function ExpandableNote({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Accordion type="single" collapsible>
      <AccordionItem value="note" className="border-0">
        <AccordionTrigger className="flex-none gap-1.5 py-1 font-normal text-muted-foreground hover:text-foreground hover:no-underline">
          {label}
        </AccordionTrigger>
        <AccordionContent className="pb-3 pt-2 text-xs">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
