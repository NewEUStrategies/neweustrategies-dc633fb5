// WIERSZE NAWIGACJI PANELU - atomy wspólne dla listy grup, wyników wyszukiwania,
// przypiętych, wysuwanych grup zwiniętego paska i szuflady na telefonie.
//
// `surface` rozdziela dwie powierzchnie, bo mają inne źródło kolorów: pasek
// bierze je z ustawień najemcy (`--gc-sidebar-*`, atrybut `data-sidebar`),
// a dymek wysuwanej grupy stoi w portalu na kolorach `popover`. Wiersz dymka
// z atrybutem paska dostałby tekst najemcy na cudzym tle - przy ciemnym pasku
// biały na białym.
import { Link } from "@tanstack/react-router";
import { ChevronRight, ExternalLink, Star } from "@/lib/lucide-shim";
import type { ComponentPropsWithRef, ComponentType, ReactElement, ReactNode } from "react";
import { adminNavItemKey, type AdminNavItem } from "@/lib/admin/adminNav";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type SidebarRowButtonProps = Omit<ComponentPropsWithRef<"button">, "children" | "onClick"> & {
  icon?: ComponentType<{ className?: string }>;
  label: ReactNode;
  title?: string;
  compact?: boolean;
  tone?: "default" | "destructive" | "accent";
  active?: boolean;
  onClick: () => void;
};

/** Wiersz akcji paska (pozycje slotu `extras`) - jeden rytm z nawigacją. */
export function SidebarRowButton({
  icon: Icon,
  label,
  title,
  compact,
  tone = "default",
  active = false,
  onClick,
  className,
  ...buttonProps
}: SidebarRowButtonProps) {
  return (
    <button
      {...buttonProps}
      type="button"
      onClick={onClick}
      title={compact ? undefined : title}
      aria-label={
        buttonProps["aria-label"] ?? (compact && typeof label === "string" ? label : undefined)
      }
      data-sidebar="menu-button"
      className={cn(
        "w-full flex items-center py-1.5 rounded-md text-[13px] text-left transition",
        compact ? "justify-center px-0" : "gap-2 px-2",
        tone === "destructive" && "text-destructive hover:bg-destructive/10",
        tone === "accent" &&
          (active
            ? "border-l-2 border-brand bg-brand/10 text-brand font-medium"
            : "border-l-2 border-transparent hover:bg-muted text-foreground"),
        tone === "default" && "text-muted-foreground hover:bg-muted",
        className,
      )}
    >
      {Icon && <Icon className="size-3.5 shrink-0" />}
      <span className={cn("truncate", tone === "accent" && "flex-1", compact && "hidden")}>
        {label}
      </span>
      {tone === "accent" && active && <ChevronRight className="size-3" />}
    </button>
  );
}

type SidebarExternalNavLinkProps = Omit<
  ComponentPropsWithRef<"a">,
  "target" | "rel" | "children"
> & {
  href: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  /** Dopisek dostępności: link opuszcza panel i otwiera się w nowej karcie. */
  hint: string;
  compact?: boolean;
};

// Pozycja prowadząca do usługi ZEWNĘTRZNEJ: ten sam rytm wiersza co <Link>, ale
// zawsze nowa karta z rel="noopener noreferrer" i glifem "external", żeby
// wyjście z panelu było odróżnialne od tras wewnętrznych. Spread ...rest
// przepuszcza propsy wstrzykiwane przez Radix Slot (tooltip w trybie compact)
// oraz ref.
export function SidebarExternalNavLink({
  href,
  icon: Icon,
  label,
  hint,
  compact = false,
  className,
  title,
  ...rest
}: SidebarExternalNavLinkProps) {
  return (
    <a
      {...rest}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title ?? (compact ? undefined : `${label} - ${hint}`)}
      aria-label={compact ? `${label} - ${hint}` : rest["aria-label"]}
      data-sidebar="menu-button"
      data-external-link="true"
      className={cn(
        "flex items-center py-1.5 rounded-md text-[13px] leading-tight transition text-foreground hover:bg-muted",
        compact ? "justify-center px-0" : "gap-2 px-2",
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className={cn("min-w-0 flex-1 truncate", compact && "hidden")}>{label}</span>
      <ExternalLink
        className={cn("size-3 shrink-0 opacity-60", compact && "hidden")}
        aria-hidden="true"
      />
      <span className="sr-only">{hint}</span>
    </a>
  );
}

export function SidebarTooltip({
  label,
  compact,
  side = "right",
  children,
}: {
  label: ReactNode;
  compact: boolean;
  side?: "right" | "top";
  children: ReactElement;
}) {
  if (!compact) return children;
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** Odznaka kolejki - ten sam licznik na pozycji, grupie i w szufladzie. */
export function NavBadge({ count, label }: { count: number; label: string }) {
  return (
    <span
      className="ml-auto inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-brand/20 px-1 text-[10px] font-semibold tabular-nums"
      aria-label={label}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export type AdminNavRowProps = {
  item: AdminNavItem;
  /** Klucz JEDYNEJ aktywnej pozycji sidebara (`adminNavItemKey`, rozstrzygnięty w adminNav). */
  activeTo: string | null;
  compact: boolean;
  externalHint: string;
  badgeLabel: string;
  groupLabel?: string;
  /** Pasek najemcy albo dymek na kolorach `popover`. */
  surface?: "sidebar" | "popover";
  /** Przypinanie: stan, etykieta akcji i przełącznik (brak = bez gwiazdki). */
  pin?: { pinned: boolean; label: string; onToggle: () => void };
  onNavigate?: () => void;
};

/** Pojedynczy wiersz nawigacji - wspólny dla każdej listy pozycji panelu. */
export function AdminNavRow({
  item,
  activeTo,
  compact,
  externalHint,
  badgeLabel,
  groupLabel,
  surface = "sidebar",
  pin,
  onNavigate,
  ...rest
}: AdminNavRowProps & Record<string, unknown>) {
  const Icon = item.icon;
  if ("href" in item) {
    return (
      <SidebarExternalNavLink
        {...rest}
        href={item.href}
        icon={Icon}
        label={item.label}
        hint={externalHint}
        compact={compact}
      />
    );
  }
  const active = adminNavItemKey(item) === activeTo;
  const link = (
    <Link
      {...rest}
      to={item.to}
      search={item.search}
      activeOptions={{ exact: true }}
      onClick={onNavigate}
      title={compact ? undefined : item.label}
      aria-label={compact ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      data-sidebar={surface === "sidebar" ? "menu-button" : undefined}
      data-active={active ? "true" : "false"}
      className={cn(
        "flex min-w-0 flex-1 items-center rounded-md py-1.5 text-[13px] leading-tight transition",
        compact ? "justify-center px-0" : "gap-2 px-2",
        pin && "pr-7",
        active
          ? "bg-brand text-brand-foreground"
          : surface === "sidebar"
            ? "text-foreground hover:bg-muted"
            : "text-popover-foreground hover:bg-muted",
      )}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className={cn("truncate", compact && "hidden")}>{item.label}</span>
      {groupLabel && !compact ? (
        <span className="ml-auto shrink-0 truncate text-[10px] uppercase tracking-wide opacity-70">
          {groupLabel}
        </span>
      ) : null}
      {!groupLabel && typeof item.badge === "number" && item.badge > 0 && !compact ? (
        <NavBadge count={item.badge} label={badgeLabel} />
      ) : null}
    </Link>
  );
  if (!pin || compact) return link;
  return (
    <div className="group/nav-row relative flex items-center">
      {link}
      <button
        type="button"
        onClick={pin.onToggle}
        aria-label={pin.label}
        aria-pressed={pin.pinned}
        title={pin.label}
        data-sidebar-toggle
        className={cn(
          "absolute right-1 inline-flex size-6 items-center justify-center rounded-md transition-opacity focus-visible:opacity-100",
          pin.pinned
            ? "opacity-70"
            : "opacity-0 group-hover/nav-row:opacity-70 group-focus-within/nav-row:opacity-70 pointer-coarse:opacity-40",
        )}
      >
        <Star className={cn("size-3", pin.pinned && "fill-current")} />
      </button>
    </div>
  );
}
