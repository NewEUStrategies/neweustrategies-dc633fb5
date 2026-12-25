// Historia edytora bloków nad treścią, którą trzyma jego rodzic (formularz
// wpisu, widget). Każda wersja językowa ma własny stos, więc cofnięcie nie
// wychodzi poza widoczny język, a zmiana języka niczego nie zapisuje.
import { useEffect, useMemo, useRef, useState } from "react";
import { liftTextAlign } from "@/lib/blocks/alignment";
import { replaceDataUrlImages } from "@/lib/blocks/persistImages";
import { EMPTY_BLOCKS_DOC, type BlocksDoc, type LocalizedBlocks } from "@/lib/blocks/types";
import { useBlocksHistory, type BlocksHistory } from "./useBlocksHistory";

export type BlocksLang = keyof LocalizedBlocks;

/** Wklejone obrazy wgrane już do biblioteki: adres `data:` -> adres pliku. */
type UploadedImages = Map<string, string>;
const NO_IMAGES: UploadedImages = new Map();

interface Options {
  initialLang?: BlocksLang;
  uploadedImages?: UploadedImages;
}

export interface LocalizedBlocksHistory {
  lang: BlocksLang;
  setLang: (lang: BlocksLang) => void;
  history: BlocksHistory;
  safe: LocalizedBlocks;
}

export function useLocalizedBlocksHistory(
  value: LocalizedBlocks | null,
  onChange: (next: LocalizedBlocks) => void,
  { initialLang = "pl", uploadedImages = NO_IMAGES }: Options = {},
): LocalizedBlocksHistory {
  const [lang, setLang] = useState<BlocksLang>(initialLang);
  const safe: LocalizedBlocks = {
    pl: value?.pl ?? EMPTY_BLOCKS_DOC,
    en: value?.en ?? EMPTY_BLOCKS_DOC,
  };
  const latest = useRef({ safe, onChange });
  latest.current = { safe, onChange };

  const send = (key: BlocksLang, doc: BlocksDoc) => {
    const next = { ...latest.current.safe, [key]: doc };
    latest.current.safe = next;
    latest.current.onChange(next);
  };
  const stacks = {
    pl: useSharedHistory(safe.pl, uploadedImages, (doc) => send("pl", doc)),
    en: useSharedHistory(safe.en, uploadedImages, (doc) => send("en", doc)),
  };
  return { lang, setLang, history: stacks[lang], safe };
}

/**
 * Stos nad dokumentem, który wraca od rodzica po każdym zapisie. Rodzic oddaje
 * ten sam obiekt, jego kopię (builder klonuje dokument) albo treść z adresem
 * pliku w miejscu wklejonego obrazu (autozapis) - to wciąż ten dokument i stos
 * zostaje. Każda inna wartość przyszła z zewnątrz i zaczyna historię od nowa.
 */
function useSharedHistory(
  stored: BlocksDoc,
  uploadedImages: UploadedImages,
  send: (doc: BlocksDoc) => void,
): BlocksHistory {
  const value = useMemo(() => liftTextAlign(stored), [stored]);
  const history = useBlocksHistory(value);
  const { doc, amend, reset } = history;
  /** Dokument, na który edytor i rodzic ostatnio się zgodzili. */
  const agreed = useRef(value);

  useEffect(() => {
    const mine = agreed.current;
    if (value === mine) return;
    agreed.current = value;
    const settle = (now: BlocksDoc) => liftTextAlign(replaceDataUrlImages(now, uploadedImages));
    const settled = settle(mine);
    if (JSON.stringify(settled) !== JSON.stringify(value)) reset(value);
    else if (settled !== mine) amend((now) => (now === mine ? value : settle(now)));
  }, [value, uploadedImages, amend, reset]);

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (doc === agreed.current) return;
    agreed.current = doc;
    sendRef.current(doc);
  }, [doc]);

  return history;
}
