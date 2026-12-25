// Publiczne renderery dla bloków Phase 2 batch 5: navigation, post-navigation-link, query-loop.
// Dane przez react-query (blocks.ts) - z prefetchem SSR w loaderze $.tsx te
// widoki renderują pełne HTML dla crawlerów zamiast pustych placeholderów.
import { useQuery } from "@tanstack/react-query";
import {
  blockNavigationQueryOptions,
  navigationMenuKey,
  postNeighborQueryOptions,
  queryLoopBlockQueryOptions,
} from "@/lib/queries/blocks";
import { useAuth } from "@/hooks/useAuth";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";
import { tileGrid } from "@/lib/content-model/tileGrid";
import { menuWithItemsQueryOptions } from "@/lib/menus/queries";
import {
  buildPublicMenuTree,
  filterMenuItemsForViewer,
  menuItemHref,
  menuItemTarget,
  mobileMegaLinks,
  pickMenuLabel,
  type SiteMenuNode,
} from "@/lib/menus/siteMenu";
import { AppLink } from "@/components/atoms/AppLink";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { formatDate, formatDateAttr } from "@/lib/i18n/format";
import { postHref } from "@/lib/routing/postHref";

type Lang = "pl" | "en";

/**
 * Tytuł wpisu w języku strony, a bez tłumaczenia drugi język - ten sam łańcuch
 * co `NavigationView` i `LatestPostsView`. Bez zapasu wpis bez tłumaczenia
 * dawał odnośnik BEZ dostępnej nazwy.
 */
function postTitle(p: { title_pl: string | null; title_en: string | null }, lang: Lang): string {
  return (lang === "en" ? p.title_en : p.title_pl) ?? p.title_pl ?? p.title_en ?? "";
}

interface NavLink {
  key: string;
  label: string;
  /** Pusty = nagłówek grupy bez własnej strony. */
  href: string;
  target?: "_blank";
  children?: NavLink[];
}

interface NavigationProps {
  menuKey: string;
  layout: string;
  lang: Lang;
  cls: string;
}

/** Menu wybrane w „Wygląd → Menu"; bez wyboru i bez takiego menu - kategorie serwisu. */
export function NavigationView({ menuKey, ...rest }: NavigationProps) {
  const key = navigationMenuKey(menuKey);
  return key ? <MenuNavigation menuKey={key} {...rest} /> : <CategoryNavigation {...rest} />;
}

function CategoryNavigation({ lang, ...rest }: Omit<NavigationProps, "menuKey">) {
  const { data: categories = [] } = useQuery(blockNavigationQueryOptions());
  const links = categories
    .map((it): NavLink => ({
      key: it.id,
      label: (lang === "en" ? it.name_en : it.name_pl) ?? it.name_pl ?? it.name_en ?? "",
      href: `/category/${it.slug}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, lang));
  return <NavList name={lang === "en" ? "Categories" : "Kategorie"} links={links} {...rest} />;
}

function MenuNavigation({ menuKey, lang, ...rest }: NavigationProps) {
  const { data: menu } = useQuery(menuWithItemsQueryOptions(menuKey));
  const { session } = useAuth();
  // Klucz wpisany kiedyś ręcznie albo menu usunięte z serwisu: kategorie, jak pokazuje panel.
  if (menu === null) return <CategoryNavigation lang={lang} {...rest} />;
  const items = filterMenuItemsForViewer(menu?.items ?? [], Boolean(session));
  const toLink = (node: SiteMenuNode): NavLink => {
    const href = menuItemHref(node);
    return {
      key: node.id,
      label: pickMenuLabel(node, lang),
      href: href === "#" ? "" : href,
      target: menuItemTarget(node) === "_blank" ? "_blank" : undefined,
      children: [
        ...node.children.map(toLink),
        // Kolumny mega menu istnieją tylko w nagłówku - tu zostają z nich linki.
        ...mobileMegaLinks(node, lang).map((link, i) => ({ key: `${node.id}-${i}`, ...link })),
      ],
    };
  };
  return (
    <NavList
      name={menu?.name || (lang === "en" ? "Navigation" : "Nawigacja")}
      links={buildPublicMenuTree(items).map(toLink)}
      {...rest}
    />
  );
}

function NavList({
  name,
  links,
  layout,
  cls,
}: {
  name: string;
  links: NavLink[];
  layout: string;
  cls: string;
}) {
  const shown = links.filter((link) => link.label);
  if (shown.length === 0) return null;
  const vertical = layout === "vertical";
  return (
    <nav className={cls} aria-label={name}>
      <ul
        role="list"
        className={`not-prose flex ${vertical ? "flex-col gap-1" : "flex-row flex-wrap gap-4"} m-0 p-0 list-none`}
      >
        {shown.map((link) => (
          <NavItem key={link.key} link={link} />
        ))}
      </ul>
    </nav>
  );
}

function NavItem({ link }: { link: NavLink }) {
  const children = (link.children ?? []).filter((child) => child.label);
  return (
    <li className="m-0 p-0">
      {link.href ? (
        <AppLink
          href={link.href}
          target={link.target}
          rel={link.target ? "noopener noreferrer" : undefined}
          className="text-sm font-medium hover:text-primary"
        >
          {link.label}
        </AppLink>
      ) : (
        <span className="text-sm font-medium text-muted-foreground">{link.label}</span>
      )}
      {children.length > 0 ? (
        <ul role="list" className="mt-1 mb-0 flex list-none flex-col gap-1 p-0 pl-3">
          {children.map((child) => (
            <NavItem key={child.key} link={child} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function PostNavigationLinkView({
  direction,
  showTitle,
  lang,
  cls,
}: {
  direction: "prev" | "next";
  showTitle: boolean;
  lang: Lang;
  cls: string;
}) {
  const ctx = useCurrentPostCtx();
  const enabled = !!ctx?.id && !!ctx?.publishedAt;
  const { data } = useQuery({
    ...postNeighborQueryOptions({
      currentId: ctx?.id ?? "",
      publishedAt: ctx?.publishedAt ?? "",
      direction,
    }),
    enabled,
  });

  if (!data) return null;
  const title = postTitle(data.post, lang);
  const arrow = direction === "next" ? "→" : "←";
  return (
    <div className={`not-prose ${cls}`}>
      <AppLink
        href={data.href}
        className="inline-flex items-center gap-2 text-sm font-medium text-foreground hover:text-primary"
      >
        {direction === "prev" && <span>{arrow}</span>}
        <span className="flex flex-col">
          <span className="text-xs text-muted-foreground uppercase tracking-wide">
            {direction === "next"
              ? lang === "en"
                ? "Next"
                : "Następny"
              : lang === "en"
                ? "Previous"
                : "Poprzedni"}
          </span>
          {showTitle && <span>{title}</span>}
        </span>
        {direction === "next" && <span>{arrow}</span>}
      </AppLink>
    </div>
  );
}

export function QueryLoopView({
  categorySlug,
  limit,
  layout,
  showExcerpt,
  showDate,
  showImage,
  orderBy,
  lang,
  cls,
}: {
  categorySlug: string;
  limit: number;
  layout: "grid" | "list";
  showExcerpt: boolean;
  showDate: boolean;
  showImage: boolean;
  orderBy: "date" | "title";
  lang: Lang;
  cls: string;
}) {
  const { data: posts = [] } = useQuery(
    queryLoopBlockQueryOptions({ categorySlug, limit, orderBy, lang }),
  );

  if (posts.length === 0) return null;

  const isGrid = layout === "grid";

  return (
    <div className={`not-prose ${cls}`}>
      <ul
        role="list"
        {...(isGrid && tileGrid(3))}
        className={`${isGrid ? "grid" : "flex flex-col"} gap-6 list-none m-0 p-0`}
      >
        {posts.map((p) => {
          const title = postTitle(p, lang);
          const excerpt = (lang === "en" ? p.excerpt_en : p.excerpt_pl) ?? "";
          // Adres kanoniczny z rodzica osadzonego w wierszu; bez niego `/post/<slug>`.
          const href = postHref(p);
          return (
            <li key={p.id} className="flex flex-col gap-2">
              {showImage && p.cover_image_url && (
                <AppLink
                  href={href}
                  className="block overflow-hidden rounded-lg"
                  style={{ aspectRatio: "4 / 3" }}
                >
                  <OptimizedImage
                    src={p.cover_image_url}
                    alt={title}
                    className="w-full h-full object-cover"
                    responsive
                    sizes="(max-width: 768px) 100vw, 400px"
                  />
                </AppLink>
              )}
              <h3 className="font-serif text-lg leading-tight m-0">
                <AppLink href={href} className="text-foreground hover:text-primary">
                  {title}
                </AppLink>
              </h3>
              {showDate && p.published_at && (
                <time
                  className="text-xs text-muted-foreground"
                  dateTime={formatDateAttr(p.published_at)}
                >
                  {formatDate(p.published_at, lang, { dateStyle: "medium" })}
                </time>
              )}
              {showExcerpt && excerpt && (
                <p className="text-sm text-muted-foreground m-0">{excerpt}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
