// Obszar wgrywania w panelu administracyjnym (PL/EN): zdania dla kilku ekranów panelu
// ponad te, które widzi też czytelnik (`i18n-upload-area`).
import i18n from "./i18n";
import "./i18n-upload-area";

const pl = {
  uploadArea: {
    tooLarge: "Plik {{name}} jest za duży - maksymalnie {{max}} MB.",
    uploadError: "Nie udało się wgrać pliku.",
    devices: {
      desktop: "Komputer",
      tablet: "Tablet",
      mobile: "Telefon",
    },
    csv: {
      title: "Wgraj plik CSV",
      description: "Przeciągnij plik .csv tutaj albo wybierz go z dysku.",
      cta: "Wybierz plik CSV",
      rowLimit: "Do {{max}} wierszy w jednym pliku.",
    },
    wxr: {
      title: "Plik WXR (.xml)",
      description:
        "Przeciągnij plik eksportu WordPressa tutaj albo wybierz go z dysku.\nwp-admin: Narzędzia → Eksport → „Strony”. Media są ściągane automatycznie z adresów w treści (jeżeli są publicznie dostępne).",
      cta: "Wybierz plik XML",
      reading: "Czytanie pliku…",
    },
    font: {
      title: "Wgraj plik fontu",
      description: "Przeciągnij plik .woff2, .woff, .ttf lub .otf tutaj albo wybierz go z dysku.",
    },
    media: {
      title: "Wgraj pliki do biblioteki",
      description:
        "Przeciągnij obrazy, audio, wideo lub PDF tutaj albo wybierz je z dysku.\nTrafią do bieżącego folderu.",
    },
    image: {
      title: "Wgraj grafikę",
    },
  },
};

const en = {
  uploadArea: {
    tooLarge: "The file {{name}} is too large - {{max}} MB at most.",
    uploadError: "The file could not be uploaded.",
    devices: {
      desktop: "Desktop",
      tablet: "Tablet",
      mobile: "Mobile",
    },
    csv: {
      title: "Upload a CSV file",
      description: "Drag a .csv file here, or pick one from your disk.",
      cta: "Choose a CSV file",
      rowLimit: "Up to {{max}} rows per file.",
    },
    wxr: {
      title: "WXR file (.xml)",
      description:
        'Drag the WordPress export file here, or pick it from your disk.\nwp-admin: Tools → Export → "Pages". Media is fetched automatically from URLs in the content (if publicly reachable).',
      cta: "Choose an XML file",
      reading: "Reading the file…",
    },
    font: {
      title: "Upload a font file",
      description: "Drag a .woff2, .woff, .ttf or .otf file here, or pick one from your disk.",
    },
    media: {
      title: "Upload files to the library",
      description:
        "Drag images, audio, video or PDFs here, or pick them from your disk.\nThey land in the current folder.",
    },
    image: {
      title: "Upload an image",
    },
  },
};

i18n.addResourceBundle("pl", "translation", pl, true, true);
i18n.addResourceBundle("en", "translation", en, true, true);

export {};
