// Pliki czekające na wysłanie w jednym oknie rozmowy. Stan stoi nad kompozytorem,
// bo pliki trafiają tu trzema drogami: z przycisku i schowka (kompozytor) oraz
// z przeciągnięcia nad całe okno (`ChatDropZone`).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { ImageQuality } from "./imageProcessing";
import type { OutgoingFile } from "./outbox";
import {
  createStagingStore,
  stagedBytes,
  type RefusalReason,
  type StagedFile,
  type StagingRefusal,
} from "./stagedFiles";
import type { ChatLang } from "./time";

/** Ile nazw wymieniamy wprost; reszta idzie jako „i jeszcze N". */
const NAMED_REFUSALS = 3;

export interface StagedFiles {
  readonly items: readonly StagedFile[];
  readonly totalBytes: number;
  /** Ile zdjęć jest jeszcze w przygotowaniu. */
  readonly preparing: number;
  /** Pliki, których nie dodano, i dlaczego - gotowe zdanie. */
  readonly notice: string | null;
  readonly quality: ImageQuality;
  readonly add: (files: Iterable<File>) => void;
  readonly remove: (id: string) => void;
  readonly clear: () => void;
  readonly take: () => OutgoingFile[];
  readonly setQuality: (quality: ImageQuality) => void;
  readonly dismissNotice: () => void;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

function refusalNotice(
  refusals: readonly StagingRefusal[],
  t: Translate,
  lang: ChatLang,
): string | null {
  if (refusals.length === 0) return null;
  const byReason = new Map<RefusalReason, string[]>();
  for (const { reason, name } of refusals) {
    byReason.set(reason, [...(byReason.get(reason) ?? []), name]);
  }
  return [...byReason]
    .map(([reason, names]) => {
      const rest = names.length - NAMED_REFUSALS;
      return t(`chat.staging.refused.${reason}`, {
        names:
          rest > 0
            ? t("chat.staging.andMore", { names: names.slice(0, NAMED_REFUSALS).join(", "), rest })
            : new Intl.ListFormat(lang).format(names),
      });
    })
    .join(" ");
}

export function useStagedFiles({ lang }: { lang: ChatLang }): StagedFiles {
  const { t } = useTranslation();
  const [store] = useState(() => createStagingStore());
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => store.clear, [store]);
  return useMemo(
    () => ({
      items: state.items,
      totalBytes: stagedBytes(state.items),
      preparing: state.items.filter((item) => item.preparing).length,
      notice: refusalNotice(state.refusals, t, lang),
      quality: state.quality,
      add: store.add,
      remove: store.remove,
      clear: store.clear,
      take: store.take,
      setQuality: store.setQuality,
      dismissNotice: store.dismissRefusals,
    }),
    [state, store, t, lang],
  );
}
