import type { ComponentType } from "react";
import type { TFunction } from "i18next";
import {
  CalendarDays,
  LayoutDashboard,
  FileText,
  File,
  FolderTree,
  Tags,
  Users,
  Image as ImageIcon,
  Settings,
  PanelLeft,
  Mail,
  Lock,
  Palette,
  LayoutGrid,
  Shapes,
  PanelsTopLeft,
  Smartphone,
  Newspaper,
  Megaphone,
  Mic,
  Film,
  Share2,
  Gauge,
  MousePointerClick,
  Clock as HistoryIcon,
  FlaskConical,
  Link as LinkIcon,
  Search,
  Send,
} from "@/lib/lucide-shim";
import {
  BadgePercent,
  BarChart3,
  BookOpen,
  Briefcase,
  Cable,
  Clock,
  CreditCard,
  Crown,
  GitBranch,
  Gift,
  HandHeart,
  Inbox,
  Landmark,
  ListChecks,
  MessageCircle,
  MessagesSquare,
  Radio,
  Route,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Workflow,
  ArrowLeftRight,
  Blocks,
  Building2,
  ChartLine,
  ClipboardList,
  Code2,
  Cookie,
  FileSearch,
  Funnel,
  GraduationCap,
  Hash,
  Languages,
  MessageSquareQuote,
  PenLine,
  ReceiptText,
  SlidersHorizontal,
  TicketPercent,
  Undo2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import {
  GoogleAdsBrandIcon,
  LinkedInBrandIcon,
  XBrandIcon,
  MetaBrandIcon,
} from "@/components/admin/atoms/PixelBrandIcons";

import { canSeeTab, hubTabsFor } from "@/lib/admin/revenue/hubTabs";
import { metricSearchEntries } from "@/lib/admin/revenue/metricSearchIndex";
import type { RevenueTabId } from "@/lib/revenue/search";

export type AdminNavIcon = ComponentType<{ className?: string }>;

/** Parametry adresu pozycji (`?tab=…`) - przekazywane `<Link search>` bez zmian. */
export type AdminNavSearch = Readonly<Record<string, string>>;

/**
 * Skrót wyszukiwarki panelu (⌘K) do PODSTRONY pozycji - np. zakładki huba
 * „Przychód i lejek". Nie stoi w pasku bocznym (pasek pokazuje tylko korzeń
 * modułu), a w wynikach wyszukiwania dostaje nazwę pozycji-rodzica jako
 * etykietę grupy, żeby „Retencja" było czytelne bez kontekstu ekranu.
 */
export type AdminNavSearchEntry = {
  to: string;
  search?: AdminNavSearch;
  label: string;
  keywords?: string[];
};

/**
 * Dwa rodzaje pozycji: wewnętrzna trasa panelu (`to`, TanStack <Link>) oraz
 * usługa zewnętrzna (`href`, nowa karta) - np. zbiórki żyjące poza panelem.
 */
export type AdminNavItem =
  | {
      to: string;
      search?: AdminNavSearch;
      /**
       * Pozycja z `search` świeci się także wtedy, gdy adres nie ma jeszcze
       * tego parametru (domyślna zakładka ekranu, np. Pixels -> Meta).
       */
      searchDefault?: boolean;
      icon: AdminNavIcon;
      label: string;
      badge?: number;
      keywords?: string[];
      searchEntries?: AdminNavSearchEntry[];
    }
  | { href: string; icon: AdminNavIcon; label: string; keywords?: string[] };

export type AdminNavGroup = {
  id: string;
  label?: string;
  /** Ikona grupy - w zwiniętym pasku jest jedynym, co z niej widać. */
  icon?: AdminNavIcon;
  items: AdminNavItem[];
};

export type BuildAdminNavArgs = {
  t: TFunction;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  clubPending: number;
  /**
   * DOKŁADNE role sesji (`useAuth().roles`). Hub „Przychód i lejek" liczy
   * widoczność z wierszy `admin`/`editor`, a nie z `isAdmin` - ten liczy też
   * samego `super_admin`, którego polityki huba nie wpuszczają (pozycja
   * prowadziłaby do `RoleGateNotice`). Ta sama reguła co pasek zakładek huba
   * (`hubTabsFor`), więc menu i hub nie mogą się rozjechać.
   */
  roles: readonly string[];
};

/** Klucz pozycji - stabilny identyfikator używany przy filtrowaniu i renderze. */
export function adminNavItemKey(item: AdminNavItem): string {
  if (!("to" in item)) return item.href;
  if (!item.search) return item.to;
  // Ten sam adres z innym `?tab=` to INNY cel - klucz musi je rozróżniać.
  const query = Object.entries(item.search)
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return `${item.to}?${query}`;
}

/** Normalizacja pod wyszukiwarkę: bez znaków diakrytycznych, lowercase. */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l");
}

export type AdminNavSearchHit = { item: AdminNavItem; groupId: string; groupLabel?: string };

/**
 * Wyszukiwarka wewnętrzna panelu: dopasowanie po etykiecie, słowach kluczowych
 * i segmencie ścieżki. Bez zewnętrznych zależności - lista pozycji jest mała,
 * więc liniowe skanowanie jest tańsze niż indeks.
 */
export function searchAdminNav(groups: AdminNavGroup[], query: string): AdminNavSearchHit[] {
  const q = normalizeSearchText(query.trim());
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const hits: Array<AdminNavSearchHit & { score: number }> = [];

  const consider = (
    item: AdminNavItem,
    context: string,
    groupId: string,
    groupLabel: string | undefined,
  ) => {
    const label = normalizeSearchText(item.label);
    const haystack = normalizeSearchText(
      [item.label, context, adminNavItemKey(item), ...(item.keywords ?? [])].join(" "),
    );
    if (!tokens.every((token) => haystack.includes(token))) return;
    const score = label.startsWith(q) ? 0 : label.includes(q) ? 1 : 2;
    hits.push({ item, groupId, groupLabel, score });
  };

  for (const group of groups) {
    for (const item of group.items) {
      consider(item, group.label ?? "", group.id, group.label);
      if (!("to" in item)) continue;
      // Skróty do podstron: dopasowanie wyłącznie po WŁASNEJ nazwie i słowach
      // kluczowych, bez nazwy grupy i rodzica - inaczej „przychód" albo
      // „monetyzacja" wypisałyby wszystkie jedenaście zakładek huba naraz.
      // Rodzic wraca jako etykieta trafienia (kontekst w wynikach).
      for (const entry of item.searchEntries ?? []) {
        consider(
          {
            to: entry.to,
            search: entry.search,
            icon: item.icon,
            label: entry.label,
            keywords: entry.keywords,
          },
          "",
          group.id,
          item.label,
        );
      }
    }
  }

  // Jeden cel = jedno trafienie. Zakładka „Ścieżki" huba i pozycja CRM
  // „Ścieżki komunikacji" prowadzą pod ten sam adres; dwa wiersze do jednego
  // ekranu to szum, więc zostaje lepiej dopasowany (pierwszy po sortowaniu).
  const seen = new Set<string>();
  return hits
    .sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label))
    .filter(({ item }) => {
      const key = adminNavItemKey(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(({ item, groupId, groupLabel }) => ({ item, groupId, groupLabel }));
}

/**
 * Nazwy zakładek huba w wyszukiwarce panelu (⌘K). Literały, nie sklejanie
 * klucza - bramka dryfu kluczy i parytet PL/EN widzą wtedy każdy brak.
 * Słowniki `adminRevenue.*` ładuje dopiero hub, więc nawigacja (montowana na
 * każdej trasie panelu) ma własne nazwy w `admin.nav.revenueTabs.*`.
 */
const REVENUE_TAB_NAV_LABEL: Readonly<Record<RevenueTabId, string>> = {
  overview: "admin.nav.revenueTabs.overview",
  mrr: "admin.nav.revenueTabs.mrr",
  funnel: "admin.nav.revenueTabs.funnel",
  retention: "admin.nav.revenueTabs.retention",
  community: "admin.nav.revenueTabs.community",
  diagnostics: "admin.nav.revenueTabs.diagnostics",
  offer: "admin.nav.revenueTabs.offer",
  access: "admin.nav.revenueTabs.access",
  journeys: "admin.nav.revenueTabs.journeys",
  metrics: "admin.nav.revenueTabs.metrics",
  inputs: "admin.nav.revenueTabs.inputs",
};

/**
 * Słowa, pod którymi administrator szuka zakładki (bez diakrytyków - tak je
 * porównuje `normalizeSearchText`). Pojęcia z treści zakładki (SPEC §2.2),
 * a nie z jej nazwy: kto szuka „churn", ma trafić w Retencję.
 */
const REVENUE_TAB_KEYWORDS: Readonly<Record<RevenueTabId, string[]>> = {
  overview: ["przeglad", "overview", "kokpit", "wymaga uwagi", "kondycja", "kpi"],
  mrr: ["mrr", "arr", "arpa", "arpu", "most mrr", "subskrypcje", "przychod zrealizowany"],
  funnel: ["lejek", "funnel", "konwersja", "rejestracje", "paywall", "kasa", "checkout"],
  retention: ["churn", "odejscia", "nrr", "grr", "kohorty", "windykacja", "anulowanie"],
  community: ["wydarzenia", "bilety", "kluby", "zgloszenia", "events", "clubs"],
  diagnostics: ["problemy", "naprawy", "mapa systemu", "diagnostics", "alerty"],
  offer: ["drabina cen", "plany", "benefity", "rabaty", "kupony", "offer"],
  access: ["paywall", "licznik", "metering", "symulator czytelnika", "access"],
  journeys: ["journeys", "automatyzacje", "sekwencje", "e-maile", "porzucony koszyk"],
  metrics: ["slownik", "benchmark", "kpi", "metrics", "ltv", "cac", "nrr"],
  inputs: ["plan mrr", "koszty", "marza", "ebitda", "cogs", "inputs"],
};

/** Adres zakładki huba: kokpit to indeks (`/admin/revenue`), reszta - `$tab`. */
function revenueTabPath(tab: RevenueTabId): string {
  return tab === "overview" ? "/admin/revenue" : `/admin/revenue/${tab}`;
}

/**
 * Skróty ⌘K do zakładek huba DLA RÓL SESJI - te same zakładki, które pokazuje
 * pasek huba (`hubTabsFor`). Redaktor nie dostaje Przychodu, Retencji ani
 * Danych wejściowych: hub dałby mu tam `RoleGateNotice`, a skrót do ekranu
 * „brak dostępu" jest gorszy niż brak skrótu.
 *
 * „Nowa ścieżka" (`/admin/revenue/journeys?new=1`) - akcja, nie ekran:
 * zakładka Ścieżek (S8) otwiera pod `?new=1` galerię szablonów z kreatorem
 * (`RevenueJourneysTab`), więc skrót prowadzi wprost do tworzenia. Ta sama
 * bramka co zakładka (`canSeeTab`): tworzyć szkic może admin i redaktor
 * (`journeyCapabilities`), autor nie widzi huba wcale (Integrator S8).
 */
function revenueHubSearchEntries(t: TFunction, roles: readonly string[]): AdminNavSearchEntry[] {
  const tabs: AdminNavSearchEntry[] = hubTabsFor(roles).map((spec) => ({
    to: revenueTabPath(spec.id),
    label: t(REVENUE_TAB_NAV_LABEL[spec.id]),
    keywords: REVENUE_TAB_KEYWORDS[spec.id],
  }));
  if (!canSeeTab("journeys", roles)) return tabs;
  return [
    ...tabs,
    {
      to: revenueTabPath("journeys"),
      search: { new: "1" },
      label: t("admin.nav.newJourney"),
      keywords: ["nowa sciezka", "new journey", "szablon"],
    },
  ];
}

/**
 * Pełna mapa nawigacji panelu. Grupowanie jest domenowe (co administrator chce
 * zrobić), a nie techniczne (gdzie mieszka trasa), dlatego np. skrzynki CRM
 * i rekrutacja stoją razem, a taksonomie klubów obok samych klubów.
 */
export function buildAdminNavGroups({
  t,
  isAdmin,
  isSuperAdmin,
  clubPending,
  roles,
}: BuildAdminNavArgs): AdminNavGroup[] {
  // Hub „Przychód i lejek" (SPEC §2.4, decyzja właściciela 2026-10-20: I9a -
  // nawigacja przed I9). Pozycję widzi dokładnie ten, kogo wpuszcza hub
  // (macierz ról §2.5: admin i redaktor; redaktor bez zakładek z kwotami).
  const hubVisible = hubTabsFor(roles).length > 0;
  const revenueHub: AdminNavItem[] = hubVisible
    ? [
        {
          to: "/admin/revenue",
          icon: Route,
          label: t("admin.nav.revenueHub"),
          keywords: [
            "przychod",
            "lejek",
            "mrr",
            "churn",
            "paywall",
            "sciezki",
            "journeys",
            "benchmark",
          ],
          // Skróty wskaźników (⌘K „NRR · Wskaźniki" → arkusz `?metric=` na
          // zakładce Wskaźniki; S7 `metricSearchIndex.ts`, Integrator S7
          // 2026-10-22) - same pary kod/identyfikator, bez rejestru S6.
          searchEntries: [
            ...revenueHubSearchEntries(t, roles),
            ...metricSearchEntries(t(REVENUE_TAB_NAV_LABEL.metrics), roles),
          ],
        },
      ]
    : [];
  // Ścieżki komunikacji to zakładka huba, ale admin szuka ich obok CRM
  // i automatyzacji - stąd druga pozycja w grupie CRM (SPEC §2.4). Ikona
  // `GitBranch` (rozgałęziona ścieżka), nie `Workflow` z SPEC: tę nosi już
  // „Automatyzacje" piętro wyżej, a w zwiniętym pasku ikona jest jedyną
  // etykietą - dwie identyczne obok siebie byłyby nie do odróżnienia.
  const journeys: AdminNavItem[] = canSeeTab("journeys", roles)
    ? [{ to: "/admin/revenue/journeys", icon: GitBranch, label: t("admin.nav.journeys") }]
    : [];

  const groups: AdminNavGroup[] = [
    {
      id: "overview",
      items: [
        {
          to: "/admin",
          icon: LayoutDashboard,
          label: t("admin.nav.dashboard"),
          keywords: ["start", "home", "pulpit"],
        },
      ],
    },
    {
      id: "content",
      label: t("admin.navGroups.content"),
      icon: Newspaper,
      items: [
        { to: "/admin/posts", icon: Newspaper, label: t("admin.nav.posts") },
        { to: "/admin/pages", icon: File, label: t("admin.nav.pages") },
        { to: "/admin/media", icon: ImageIcon, label: t("admin.nav.media") },
        { to: "/admin/content-area", icon: FileText, label: t("admin.nav.contentArea") },
        { to: "/admin/versions", icon: HistoryIcon, label: t("admin.nav.versions") },
        // Dane stron /finansowanie, /rada-programowa i /raport-roczny - sąsiad
        // wersji dokumentów, bo polityka korekt i zasady wydawnicze żyją tam.
        {
          to: "/admin/transparency",
          icon: Building2,
          label: t("admin.nav.transparency"),
          keywords: [
            "przejrzystość",
            "finansowanie",
            "darczyńcy",
            "rada",
            "raport roczny",
            "funding",
          ],
        },
        { to: "/admin/related-posts", icon: Share2, label: t("admin.nav.relatedPosts") },
        { to: "/admin/personalized", icon: SlidersHorizontal, label: t("admin.nav.personalized") },
      ],
    },
    {
      id: "taxonomy",
      label: t("admin.navGroups.taxonomy"),
      icon: FolderTree,
      items: [
        { to: "/admin/categories", icon: FolderTree, label: t("admin.nav.categories") },
        { to: "/admin/category-colors", icon: Palette, label: t("admin.nav.categoryColors") },
        { to: "/admin/tags", icon: Tags, label: t("admin.nav.tags") },
        { to: "/admin/glossary", icon: BookOpen, label: t("admin.nav.glossary") },
      ],
    },
    {
      id: "media",
      label: t("admin.navGroups.media"),
      icon: Film,
      items: [
        { to: "/admin/podcasts", icon: Mic, label: t("admin.nav.podcasts") },
        { to: "/admin/web-stories", icon: Film, label: t("admin.nav.webStories") },
        { to: "/admin/live-blog", icon: Radio, label: t("admin.nav.liveBlog") },
        { to: "/admin/tracker", icon: Landmark, label: t("admin.nav.tracker") },
        { to: "/admin/programs", icon: Briefcase, label: t("admin.nav.programs") },
        {
          to: "/admin/research-programs",
          icon: FlaskConical,
          label: t("admin.nav.researchPrograms"),
        },
      ],
    },
    {
      id: "design",
      label: t("admin.navGroups.design"),
      icon: Palette,
      items: [
        { to: "/admin/appearance", icon: PanelsTopLeft, label: t("admin.nav.appearance") },
        {
          to: "/admin/appearance/category-archive",
          icon: FolderTree,
          label: t("admin.appearance.categoryArchive"),
        },
        {
          to: "/admin/appearance/tag-archive",
          icon: Tags,
          label: t("admin.appearance.tagArchive"),
        },
        { to: "/admin/theme-options", icon: Palette, label: t("admin.nav.themeOptions") },
        { to: "/admin/post-layouts", icon: LayoutGrid, label: t("admin.nav.postLayouts") },
        { to: "/admin/expert-layouts", icon: Users, label: t("admin.nav.expertLayouts") },
        {
          to: "/admin/settings/mobile-bottom-bar",
          icon: Smartphone,
          label: t("admin.nav.mobileBottomBar"),
        },
        { to: "/admin/key-takeaways", icon: ListChecks, label: t("admin.nav.keyTakeaways") },
        { to: "/admin/toc", icon: ListChecks, label: t("admin.nav.toc") },
        { to: "/admin/reading-time", icon: Clock, label: t("admin.nav.readingTime") },
        { to: "/admin/icons", icon: Shapes, label: t("admin.nav.icons") },
        ...(isAdmin
          ? [{ to: "/admin/greetings", icon: MessageCircle, label: t("admin.nav.greetings") }]
          : []),
        ...(isSuperAdmin
          ? [
              { to: "/admin/names", icon: Users, label: t("admin.nav.names") },
              {
                to: "/admin/super/mobile-drawer",
                icon: PanelLeft,
                label: t("admin.nav.mobileDrawer"),
              },
            ]
          : []),
      ],
    },
    {
      id: "monetization",
      label: t("admin.navGroups.monetization"),
      icon: TrendingUp,
      items: [
        ...revenueHub,
        { to: "/admin/monetization", icon: TrendingUp, label: t("admin.nav.monetization") },
        {
          to: "/admin/monetization-ledger",
          icon: ReceiptText,
          label: t("admin.nav.monetizationLedger"),
        },
        { to: "/admin/paywall", icon: Lock, label: t("admin.nav.paywall") },
        { to: "/admin/pricing", icon: BadgePercent, label: t("admin.nav.pricing") },
        { to: "/admin/membership", icon: Crown, label: t("admin.nav.membership") },
        { to: "/admin/members", icon: Users, label: t("admin.nav.members") },
        { to: "/admin/gifting", icon: Gift, label: t("admin.nav.gifting") },
        { to: "/admin/coupons", icon: TicketPercent, label: t("admin.nav.coupons") },
        { to: "/admin/library", icon: BookOpen, label: t("admin.nav.library") },
        { to: "/admin/organizations", icon: Building2, label: t("admin.nav.organizations") },
        { to: "/admin/ads", icon: Megaphone, label: t("admin.nav.ads") },
      ],
    },
    {
      id: "billing",
      label: t("admin.navGroups.billing"),
      icon: CreditCard,
      items: [
        {
          to: "/admin/billing",
          icon: CreditCard,
          label: t("admin.nav.billing"),
          keywords: ["stripe", "platnosci", "payments", "faktury"],
        },
        {
          to: "/admin/billing-reconcile",
          icon: ArrowLeftRight,
          label: t("admin.nav.billingReconcile"),
          keywords: ["webhook", "stripe", "rekoncyliacja"],
        },
        {
          to: "/admin/billing-settlements",
          icon: Undo2,
          label: t("admin.nav.billingSettlements"),
          keywords: ["zwroty", "refunds", "rozliczenia", "settlements", "status"],
        },
        {
          to: "/admin/billing-audit",
          icon: FileSearch,
          label: t("admin.nav.billingAudit"),
          keywords: ["audyt", "audit", "webhook", "csv", "xlsx", "ksiegowosc"],
        },
        { to: "/admin/donations", icon: HandHeart, label: t("admin.nav.donations") },
      ],
    },
    {
      id: "marketing",
      label: t("admin.navGroups.marketing"),
      icon: Megaphone,
      items: [
        { to: "/admin/newsletter", icon: Mail, label: t("admin.nav.newsletter") },
        { to: "/admin/popups", icon: MousePointerClick, label: t("admin.nav.popups") },
        {
          to: "/admin/settings/social-preview",
          icon: ImageIcon,
          label: t("admin.nav.socialPreview"),
        },
        { to: "/admin/experiments", icon: FlaskConical, label: t("admin.nav.experiments") },
        {
          to: "/admin/seo",
          icon: Search,
          label: t("admin.nav.seo"),
          // Wyszukiwarka panelu (⌘K) jest jedyną drogą do ZAKŁADEK kokpitu SEO -
          // w nawigacji stoi tylko jego korzeń. Bez tych słów redakcja szukająca
          // "og image" albo "tytuł w Google" nie trafia nigdzie.
          keywords: [
            "seo",
            "google",
            "wyszukiwarka",
            "tytul",
            "title",
            "opis",
            "description",
            "og",
            "og image",
            "open graph",
            "karta",
            "social",
            "udostepnianie",
            "sitemap",
            "robots",
            "search console",
            "strona glowna",
            "homepage",
            "nazwa serwisu",
            "site name",
          ],
        },
        { to: "/admin/redirects", icon: LinkIcon, label: t("admin.nav.redirects") },
        // Piksele reklamowe i pomiar (tylko administrator) - w grupie Marketing,
        // bo to praca kampanijna (konwersje, zgody), a nie konfiguracja serwisu.
        // Pięć pierwszych pozycji prowadzi do zakładek jednego ekranu Pixels.
        ...(isAdmin
          ? [
              {
                to: "/admin/settings/marketing",
                search: { tab: "google" },
                searchDefault: true,
                icon: GoogleAdsBrandIcon,
                label: t("admin.nav.pixelsGoogleAds"),
                keywords: [
                  "google ads",
                  "ads",
                  "adwords",
                  "konwersje",
                  "conversions",
                  "aw-",
                  "grants",
                ],
              },
              {
                to: "/admin/settings/marketing",
                search: { tab: "meta" },
                icon: MetaBrandIcon,
                label: t("admin.nav.pixelsMeta"),
                keywords: ["pixel", "piksel", "meta", "facebook", "instagram", "capi", "pixels"],
              },
              {
                to: "/admin/settings/marketing",
                search: { tab: "linkedin" },
                icon: LinkedInBrandIcon,
                label: t("admin.nav.pixelsLinkedIn"),
                keywords: ["linkedin", "insight", "konwersje", "conversions", "lejek", "pixels"],
              },
              {
                to: "/admin/settings/marketing",
                search: { tab: "x" },
                icon: XBrandIcon,
                label: t("admin.nav.pixelsX"),
                keywords: [
                  "x",
                  "twitter",
                  "x ads",
                  "twq",
                  "piksel",
                  "pixel",
                  "konwersje",
                  "pixels",
                ],
              },
              {
                to: "/admin/settings/marketing",
                search: { tab: "other" },
                icon: Code2,
                label: t("admin.nav.pixelsOther"),
                keywords: ["tiktok", "html", "head", "body", "tag", "pixels"],
              },
              {
                to: "/admin/settings/analytics",
                icon: ChartLine,
                label: t("admin.nav.trackingSettings"),
                keywords: [
                  "ga4",
                  "google",
                  "analytics",
                  "clarity",
                  "gtm",
                  "tag manager",
                  "plausible",
                ],
              },
              {
                to: "/admin/settings/cookie-banner",
                icon: Cookie,
                label: t("admin.nav.cookieBanner"),
                keywords: ["zgody", "consent", "rodo", "gdpr", "cookies"],
              },
            ]
          : []),
      ],
    },
    {
      id: "crm",
      label: t("admin.navGroups.crm"),
      icon: Inbox,
      items: [
        { to: "/admin/crm", icon: Users, label: t("admin.nav.crm") },
        { to: "/admin/crm/funnel", icon: Funnel, label: t("admin.nav.crmFunnel") },
        { to: "/admin/companies", icon: Building2, label: t("admin.nav.companies") },
        { to: "/admin/workflows", icon: Workflow, label: t("admin.nav.workflows") },
        ...journeys,
        { to: "/admin/integrations", icon: Cable, label: t("admin.nav.integrations") },
        { to: "/admin/contact", icon: Inbox, label: t("admin.nav.contact") },
        {
          to: "/admin/newsletter/outbox",
          icon: Send,
          label: t("admin.nav.emailOutbox"),
          keywords: ["maile", "wysylka", "outbox", "email", "zaproszenia", "log"],
        },
        {
          to: "/admin/expert-requests",
          icon: MessageSquareQuote,
          label: t("admin.nav.expertRequests"),
        },
        { to: "/admin/careers", icon: Briefcase, label: t("admin.nav.careers") },
        { to: "/admin/hiring", icon: UserPlus, label: t("admin.nav.hiring") },
      ],
    },
    {
      id: "community",
      label: t("admin.navGroups.community"),
      icon: MessagesSquare,
      items: [
        { to: "/admin/community", icon: Users, label: t("admin.nav.community") },
        {
          to: "/admin/community/clubs",
          icon: MessagesSquare,
          label: t("admin.nav.clubs"),
          badge: clubPending,
        },
        {
          to: "/admin/community/clubs/applications",
          icon: ClipboardList,
          label: t("admin.nav.clubApplications"),
        },
        {
          to: "/admin/community/clubs/specializations",
          icon: GraduationCap,
          label: t("admin.nav.clubSpecializations"),
        },
        { to: "/admin/community/clubs/topics", icon: Hash, label: t("admin.nav.clubTopics") },
        { to: "/admin/community/clubs/elements", icon: Blocks, label: t("admin.nav.clubElements") },
        { to: "/admin/comments", icon: MessageCircle, label: t("admin.nav.comments") },
      ],
    },
    {
      // KRYTERIUM PODZIALU: obiekt nalezy do PANELU, jesli jego wiersz w bazie
      // nie ma `event_id`; do STUDIA wydarzenia, jesli ma.
      //
      // Dlatego zostaja tu dokladnie dwie pozycje. Lista wydarzen to katalog
      // calej organizacji (i jedyne miejsce, z ktorego da sie wydarzenie
      // USUNAC - pilnuje tego bramka `eventDeleteReachable.test.ts`).
      // `event_types` ma `tenant_id` i unikat `(tenant_id, key)`, a NIE MA
      // kolumny `event_id`: rodzaj jest szablonem dziedziczenia dla wydarzen,
      // ktore jeszcze nie istnieja, wiec nie da sie go trzymac wewnatrz
      // jednego wydarzenia.
      //
      // SZESC POZYCJI STAD ZNIKLO (rejestracja, agenda, sponsorzy, na miejscu,
      // spotkania, regulaminy) i to nie jest utrata funkcji. Kazdy z tych
      // ekranow zaczynal sie od droplisty „wybierz wydarzenie" - czyli pytal
      // o to samo, co studio wie z adresu. Wszystkie ich panele przyjmuja
      // `eventId` i sa zamontowane w studiu, w czterech przypadkach na WIECEJ
      // ekranach niz stary ekran modulu. Wzorzec (Swapcard Studio) trzyma ten
      // sam podzial: nad sidebarem studia stoi wyjscie „Back to the community",
      // a w samym sidebarze nie ma ani jednej pozycji org-wide.
      id: "events",
      label: t("admin.navGroups.events"),
      icon: CalendarDays,
      items: [
        { to: "/admin/events", icon: CalendarDays, label: t("admin.nav.events") },
        { to: "/admin/events/types", icon: Shapes, label: t("admin.nav.eventTypes") },
        // Dowiazania kont do kartotek uczestnikow (REG-01, D14): `event_people`
        // nie ma `event_id`, wiec ekran nalezy do panelu. Tylko administrator -
        // RPC stoja za `assert_event_admin_tenant()`.
        ...(isAdmin
          ? [
              {
                to: "/admin/events/account-bindings",
                icon: UserCheck,
                label: t("admin.nav.eventAccountBindings"),
              },
            ]
          : []),
      ],
    },
  ];

  if (isAdmin) {
    groups.push(
      {
        id: "analytics",
        label: t("admin.navGroups.analytics"),
        icon: ChartLine,
        items: [
          { to: "/admin/analytics", icon: ChartLine, label: t("admin.nav.analytics") },
          { to: "/admin/analytics/bi", icon: BarChart3, label: t("admin.nav.analyticsBi") },
          { to: "/admin/audience", icon: UsersRound, label: t("admin.nav.audience") },
          { to: "/admin/performance", icon: Gauge, label: t("admin.nav.performance") },
        ],
      },
      {
        id: "system",
        label: t("admin.navGroups.system"),
        icon: Settings,
        items: [
          { to: "/admin/users", icon: Users, label: t("admin.nav.users") },
          { to: "/admin/authors", icon: PenLine, label: t("admin.nav.authors") },
          { to: "/admin/permissions", icon: ShieldCheck, label: t("admin.nav.permissions") },
          { to: "/admin/i18n", icon: Languages, label: t("admin.nav.i18nAudit") },
          ...(isSuperAdmin
            ? [{ to: "/admin/login-settings", icon: Lock, label: t("admin.nav.loginSettings") }]
            : []),
          { to: "/admin/settings", icon: Settings, label: t("admin.nav.settings") },
        ],
      },
    );
  }

  return groups;
}

/**
 * Czy pozycja nawigacji PASUJE do ścieżki (dopasowanie kandydujące).
 *
 * Sam prefiks nie wystarcza do podświetlenia: na `/admin/events/types` pasuje
 * zarówno pozycja `/admin/events`, jak i `/admin/events/types`. Wybór jednego
 * zwycięzcy robi `resolveActiveNavTarget` - tutaj tylko odsiewamy pozycje,
 * które świadomie NIE mają się podświetlać na podtrasach.
 */
export function navItemMatchesPath(to: string, path: string): boolean {
  if (path === to) return true;
  if (to === "/admin") return false;
  // Kontakty CRM podświetlamy tylko na /admin/crm i szczegółach kontaktu,
  // nie w lejku ani firmach.
  if (to === "/admin/crm") return /^\/admin\/crm\/(?!funnel|companies)[^/]+/.test(path);
  // Skrót do klubów ma własną pozycję, więc "Społeczność" nie może się
  // podświetlać razem z nim.
  if (to === "/admin/community" && path.startsWith("/admin/community/clubs")) return false;
  return path.startsWith(`${to}/`);
}

/**
 * DOKŁADNIE JEDNA aktywna pozycja w całym sidebarze: z kandydatów wygrywa ten
 * z najdłuższą trasą, więc na `/admin/events/types` świeci się „Wydarzenia -
 * rodzaje", a nadrzędne „Wydarzenia" już nie.
 */
export function resolveActiveNavTarget(
  groups: AdminNavGroup[],
  path: string,
  search: Readonly<Record<string, unknown>> = {},
): string | null {
  let best: { key: string; score: number } | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      if (!("to" in item)) continue;
      if (!navItemMatchesPath(item.to, path)) continue;
      if (item.search && !navItemSearchMatches(item, search)) continue;
      // Dłuższa trasa wygrywa; przy tej samej trasie - pozycja z zakładką.
      const score = item.to.length * 2 + (item.search ? 1 : 0);
      if (best === null || score > best.score) best = { key: adminNavItemKey(item), score };
    }
  }
  return best?.key ?? null;
}

function navItemSearchMatches(
  item: { search?: AdminNavSearch; searchDefault?: boolean },
  search: Readonly<Record<string, unknown>>,
): boolean {
  return Object.entries(item.search ?? {}).every(([key, value]) => {
    const current = search[key];
    if (current === undefined || current === null || current === "") {
      return item.searchDefault === true;
    }
    return String(current) === value;
  });
}

/**
 * Trasy, na których pasek boczny panelu startuje ZWINIĘTY - edytor wpisu,
 * edytor strony i wygląd potrzebują szerokości na formularz, a edytor ścieżki
 * komunikacji (`/admin/revenue/journeys/<id>`) - na kanwę grafu. Lista ścieżek
 * (`/admin/revenue/journeys`, zakładka huba) i sam hub zostają z pełnym
 * paskiem: tam pasek jest nawigacją, a nie przeszkodą.
 *
 * MIESZKA TU, A NIE W `AdminShell.tsx`, bo tę samą decyzję podejmują DWA
 * niezależne komponenty: powłoka i jej SZKIELET (`AdminShellSkeleton`,
 * montowany przez `routes/admin.tsx` na czas rozstrzygania sesji). Dopóki
 * predykat był literałem wewnątrz powłoki, szkielet nie miał jak go poznać
 * i rysował pasek 224 px tam, gdzie powłoka po nim stawiała 48 px - czyli sam
 * produkował przesunięcie 176 px, które miał zdejmować.
 */
export function isCompactSidebarRoute(path: string): boolean {
  return (
    /^\/admin\/(posts|pages)\/[^/]+$/.test(path) ||
    /^\/admin\/revenue\/journeys\/[^/]+$/.test(path) ||
    path.startsWith("/admin/appearance")
  );
}
