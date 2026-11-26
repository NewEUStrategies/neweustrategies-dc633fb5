// Treść BAZOWA dokumentu /polityka-korekt - celowo bez tekstu polityki.
//
// DECYZJA WŁAŚCICIELA 2026-11-26: polityka korekt jest sekcją PRYWATNĄ
// („nie prowadzimy aktualnie"), a jej projekt nie może leżeć w kodzie
// aplikacji, bo trafiałby do publicznych plików JavaScript serwisu. Projekt
// żyje w bazie jako SZKIC wersji (migracja 20261126100000, panel
// /admin/versions), chroniony polityką restrykcyjną
// `ldv_transparency_private_docs`. Ten plik daje wyłącznie neutralny zapis,
// który rejestr dokumentów wymaga dla każdego klucza: pokazuje go strona
// upublicznionej sekcji, dopóki administrator nie opublikuje wersji.
import type { LegalDocContent } from "../types";
import { CORRECTIONS_POLICY_META } from "../meta";

export const CORRECTIONS_POLICY_CONTENT: LegalDocContent = {
  pl: {
    eyebrow: "Przejrzystość",
    ...CORRECTIONS_POLICY_META.pl,
    updated: "",
    sections: [
      {
        id: "w-przygotowaniu",
        icon: "FileText",
        heading: "Dokument w przygotowaniu",
        paragraphs: ["Treść dokumentu jest w przygotowaniu."],
      },
    ],
  },
  en: {
    eyebrow: "Transparency",
    ...CORRECTIONS_POLICY_META.en,
    updated: "",
    sections: [
      {
        id: "w-przygotowaniu",
        icon: "FileText",
        heading: "Document in preparation",
        paragraphs: ["This document is being prepared."],
      },
    ],
  },
};
