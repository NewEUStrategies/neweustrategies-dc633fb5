// Molekuła: opis obrazu zaproponowany przez AI, pod polem „Opis obrazu".
import type { AiTextRequest } from "@/lib/seo/aiText.functions";
import { AiSuggest } from "./AiSuggest";

interface Props {
  /** Adres obrazu; bez niego nie ma czego opisywać. */
  src: unknown;
  lang: AiTextRequest["lang"];
  onUse: (text: string) => void;
}

export function AltSuggest({ src, lang, onUse }: Props) {
  if (typeof src !== "string" || src.trim() === "") return null;
  // `key`: propozycje poprzedniego obrazu nie mogą zostać przy nowym.
  return (
    <AiSuggest
      key={`${lang}:${src}`}
      kind="alt"
      request={() => ({ kind: "alt", lang, src })}
      onUse={onUse}
    />
  );
}
