// Atom: nazwana grupa pól formularza warstwy.
//
// Kontrakt dostępności: to `<fieldset>` z `<legend>`, nie `<div>` z akapitem.
// Formularz warstwy ma kilka takich grup po kilka pól; bez legendy czytnik
// czyta dwadzieścia pól jako jedną płaską listę i nie da się usłyszeć, że
// „Link kontaktowy" należy do „Przycisku", a nie do „Ceny". Bez ramki: grupa
// stoi już w karcie warstwy.
import type { ReactNode } from "react";

export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-2 p-0 text-xs font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}
