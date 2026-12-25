// Słownik ekranu /admin/seo/links i linków w panelu edytora.
import i18n from "@/lib/i18n";

const pl = {
  adminLinkMap: {
    title: "Linki wewnętrzne",
    subtitle:
      "Dokąd prowadzą linki w Twoich tekstach i do czego nikt nie prowadzi. Google znajduje nowe strony po linkach.",
    loadError: "Nie udało się wczytać mapy linków.",
    notDeployed: "Mapa linków pojawi się po wdrożeniu migracji bazy danych.",
    waiting: "Treści jeszcze nieprzeczytane: {{n}}. Liczby poniżej są na razie niepełne.",
    filter: "Co pokazać",
    views: {
      broken: {
        label: "Zepsute",
        hint: "Te linki prowadzą czytelnika na stronę błędu. Popraw adres w tekście albo przekieruj stary adres na nowy.",
        empty: "Żaden link w treści nie prowadzi donikąd.",
      },
      redirect: {
        label: "Przez przekierowanie",
        hint: "Działają, ale okrężną drogą. Wpisz w tekście adres docelowy.",
        empty: "Wszystkie linki prowadzą prosto do celu.",
      },
      orphans: {
        label: "Bez linków",
        hint: "Nie prowadzi do nich ani menu, ani żaden tekst. Dodaj link z podobnej treści.",
        empty: "Do każdej treści prowadzi co najmniej jeden link.",
      },
      pillars: {
        label: "Filarowe",
        hint: "Najważniejsze teksty serwisu. Powinny mieć najwięcej linków i aktualne dane.",
        empty:
          "Żadna treść nie jest jeszcze oznaczona. Wybierz „Wszystkie” i oznacz kilka gwiazdką.",
      },
      all: {
        label: "Wszystkie",
        hint: "Od treści z najmniejszą liczbą linków.",
        empty: "Nie ma jeszcze opublikowanych treści.",
      },
    },
    help: {
      broken:
        "Link do adresu, pod którym nie ma treści, przekierowania ani strony serwisu. Adresów wydarzeń, kategorii i plików nie sprawdzamy, więc ich tu nie ma.",
      redirect:
        "Czytelnik trafia do celu, ale serwis musi go najpierw przenieść. Prosty adres jest szybszy i nie zepsuje się po usunięciu reguły.",
      orphans:
        "Treść, do której nie prowadzi menu ani żaden link z innego wpisu lub strony. Listy budowane automatycznie, np. na stronie kategorii, się nie liczą.",
      pillars:
        "Kilka najważniejszych tekstów, do których mają prowadzić pozostałe. Oznaczasz je gwiazdką tutaj albo w celach treści.",
      inbound: "Ile innych wpisów i stron prowadzi tu linkiem w tekście.",
    },
    source: "Skąd",
    anchor: "tekst linku: {{text}}",
    anchorNone: "link bez tekstu",
    fixInText: "Popraw w tekście",
    addRedirect: "Dodaj przekierowanie",
    newAddress: "Nowy adres",
    copyAddress: "Kopiuj adres {{path}}",
    copied: "Adres skopiowany.",
    copyFailed: "Nie udało się skopiować adresu.",
    sources_one: "{{count}} treść",
    sources_few: "{{count}} treści",
    sources_many: "{{count}} treści",
    sources_other: "{{count}} treści",
    columnContent: "Treść",
    columnInbound: "Linki do niej",
    inMenu: "w menu",
    changed: "zmieniono {{date}}",
    few: "za mało linków, celuj w {{min}}",
    old: "bez zmian od ponad pół roku, sprawdź dane",
    markPillar: "Oznacz jako filarową: {{title}}",
    unmarkPillar: "Usuń oznaczenie filarowej: {{title}}",
    pillarError: "Nie udało się zapisać oznaczenia.",
    findSources: "Skąd podlinkować",
    findingSources: "Szukam podobnych treści…",
    sourcesError: "Nie udało się wyszukać podobnych treści.",
    noSources: "Nie ma podobnych treści. Rozważ link z menu albo ze strony kategorii.",
    sourcesIntro: "Podobne treści. Otwórz jedną z nich i dodaj link do tej:",
    editor: {
      title: "Linki wewnętrzne",
      inbound: "Prowadzą tu ({{n}})",
      inboundNone: "Nie prowadzi tu żaden tekst.",
      inboundMenu: "Jest w menu serwisu.",
      issues: "Do poprawy w tym tekście",
      broken: "nic tu nie ma",
      redirect: "przeniesiony na {{path}}",
      fixHref: "Popraw adres",
      hrefFixed: "Adres linku poprawiony.",
      offers: "Możesz podlinkować",
      offersHelp:
        "Słowa w tym tekście, które nazywają inną Twoją treść: jej frazę główną albo tytuł. Najpierw treści filarowe i te, do których prowadzi najmniej linków.",
      noOffers: "Tekst nie nazywa żadnej innej treści. Zajrzyj do podobnych niżej.",
      insert: "Wstaw link",
      insertNamed: "Wstaw link do: {{title}}",
      inserted: "Link wstawiony. Cofniesz go skrótem Ctrl+Z.",
      editFailed: "Nie udało się zmienić tego miejsca. Popraw je ręcznie w tekście.",
      showAll: "Pokaż wszystkie ({{n}})",
      similar: "Podobne treści",
    },
  },
};

const en: typeof pl = {
  adminLinkMap: {
    title: "Internal links",
    subtitle:
      "Where the links in your texts lead and what nobody links to. Google finds new pages by following links.",
    loadError: "The link map could not be loaded.",
    notDeployed: "The link map will appear once the database migration is deployed.",
    waiting: "Content not read yet: {{n}}. The numbers below are incomplete for now.",
    filter: "What to show",
    views: {
      broken: {
        label: "Broken",
        hint: "These links take the reader to an error page. Fix the address in the text or redirect the old address to a new one.",
        empty: "No link in the content leads nowhere.",
      },
      redirect: {
        label: "Via a redirect",
        hint: "They work, but take a detour. Put the final address in the text.",
        empty: "Every link goes straight to its target.",
      },
      orphans: {
        label: "No links",
        hint: "Neither the menu nor any text leads to them. Add a link from similar content.",
        empty: "At least one link leads to every item.",
      },
      pillars: {
        label: "Pillar",
        hint: "The most important texts on the site. They should have the most links and current data.",
        empty: "Nothing is marked yet. Choose “All” and mark a few with a star.",
      },
      all: {
        label: "All",
        hint: "Starting with the content that has the fewest links.",
        empty: "There is no published content yet.",
      },
    },
    help: {
      broken:
        "A link to an address with no content, no redirect and no page of the site. We do not check the addresses of events, categories and files, so they are not listed.",
      redirect:
        "The reader gets there, but the site has to move them first. A direct address is faster and does not break when the rule is removed.",
      orphans:
        "Content that neither the menu nor any link in another post or page leads to. Lists built automatically, such as on a category page, do not count.",
      pillars:
        "A few most important texts that the others should lead to. Mark them with a star here or in the content targets.",
      inbound: "How many other posts and pages link here in their text.",
    },
    source: "From",
    anchor: "link text: {{text}}",
    anchorNone: "a link without text",
    fixInText: "Fix in the text",
    addRedirect: "Add a redirect",
    newAddress: "New address",
    copyAddress: "Copy the address {{path}}",
    copied: "Address copied.",
    copyFailed: "The address could not be copied.",
    sources_one: "{{count}} item",
    sources_few: "{{count}} items",
    sources_many: "{{count}} items",
    sources_other: "{{count}} items",
    columnContent: "Content",
    columnInbound: "Links to it",
    inMenu: "in the menu",
    changed: "changed {{date}}",
    few: "too few links, aim for {{min}}",
    old: "unchanged for over half a year, check the data",
    markPillar: "Mark as pillar: {{title}}",
    unmarkPillar: "Remove the pillar mark: {{title}}",
    pillarError: "The mark could not be saved.",
    findSources: "Where to link from",
    findingSources: "Looking for similar content…",
    sourcesError: "Similar content could not be found because of an error.",
    noSources: "There is no similar content. Consider a link in the menu or on a category page.",
    sourcesIntro: "Similar content. Open one of these and add a link to this item:",
    editor: {
      title: "Internal links",
      inbound: "Linking here ({{n}})",
      inboundNone: "No text links here.",
      inboundMenu: "It is in the site menu.",
      issues: "To fix in this text",
      broken: "there is nothing here",
      redirect: "moved to {{path}}",
      fixHref: "Fix the address",
      hrefFixed: "The link address is fixed.",
      offers: "You can link",
      offersHelp:
        "Words in this text that name another piece of your content: its focus keyphrase or title. Pillar content and content with the fewest links come first.",
      noOffers: "The text does not name any other content. See similar content below.",
      insert: "Insert link",
      insertNamed: "Insert a link to: {{title}}",
      inserted: "Link inserted. Ctrl+Z undoes it.",
      editFailed: "This place could not be changed. Edit it by hand in the text.",
      showAll: "Show all ({{n}})",
      similar: "Similar content",
    },
  },
};

let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
