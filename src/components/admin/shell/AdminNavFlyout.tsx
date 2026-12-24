// WYSUWANA GRUPA ZWINIĘTEGO PASKA.
//
// Zwinięty pasek (edytory, wariant `style-4` najemcy, świadomy wybór) rysował
// wszystkie pozycje mapy jako kolumnę kilkudziesięciu ikon: żeby trafić w
// „Rozliczenia i zwroty", trzeba było najeżdżać na kolejne piktogramy i czytać
// dymki. Teraz pasek pokazuje jedenaście IKON GRUP, a pozycje otwierają się
// obok, z nazwami. Klik i klawiatura działają zawsze; najechanie myszą otwiera
// grupę dodatkowo (tylko `pointerType === "mouse"`, dotyk nie ma najechania).
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AdminNavRow } from "@/components/admin/shell/AdminNavRow";
import { adminNavItemKey, type AdminNavGroup } from "@/lib/admin/adminNav";
import { cn } from "@/lib/utils";

/** Zwłoka zamknięcia - kursor musi zdążyć przejechać z ikony do dymka. */
const CLOSE_DELAY_MS = 160;

type AdminNavFlyoutProps = {
  group: AdminNavGroup;
  active: boolean;
  activeTo: string | null;
  badge: number;
  externalHint: string;
  badgeLabel: string;
};

export function AdminNavFlyout({
  group,
  active,
  activeTo,
  badge,
  externalHint,
  badgeLabel,
}: AdminNavFlyoutProps) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  /** Klawiatura wchodzi do środka dymka; mysz zostawia ognisko, gdzie było. */
  const focusOnOpen = useRef(false);
  const Icon = group.icon ?? group.items[0]?.icon;
  const label = group.label ?? "";

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const hoverOpen = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(closeTimer.current);
    focusOnOpen.current = false;
    setOpen(true);
  };
  const hoverClose = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-sidebar="menu-button"
          data-active={active ? "true" : "false"}
          onPointerEnter={hoverOpen}
          onPointerLeave={hoverClose}
          // Radix przełącza stan klikiem - po otwarciu najechaniem klik
          // zamykałby grupę, w którą użytkownik właśnie celuje.
          onClick={(event) => {
            event.preventDefault();
            window.clearTimeout(closeTimer.current);
            focusOnOpen.current = event.detail === 0;
            setOpen(true);
          }}
          className={cn(
            "relative flex h-8 w-full items-center justify-center rounded-md transition",
            active ? "bg-brand text-brand-foreground" : "text-foreground hover:bg-muted",
          )}
        >
          {Icon ? <Icon className="size-4 shrink-0" /> : null}
          {badge > 0 ? (
            <span
              aria-hidden="true"
              className="absolute right-1 top-1 size-1.5 rounded-full bg-brand ring-2 ring-card"
            />
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        collisionPadding={8}
        aria-label={label}
        onPointerEnter={hoverOpen}
        onPointerLeave={hoverClose}
        // Otwarcie najechaniem nie może wyrwać ogniska z formularza.
        onOpenAutoFocus={(event) => {
          if (!focusOnOpen.current) event.preventDefault();
        }}
        className="max-h-[min(32rem,var(--radix-popover-content-available-height))] w-60 overflow-y-auto p-1.5"
      >
        <p className="px-2 pb-1 pt-0.5 text-[11px] font-semibold text-muted-foreground">{label}</p>
        <div className="space-y-0.5">
          {group.items.map((item) => (
            <AdminNavRow
              key={adminNavItemKey(item)}
              item={item}
              activeTo={activeTo}
              compact={false}
              surface="popover"
              externalHint={externalHint}
              badgeLabel={badgeLabel}
              onNavigate={() => setOpen(false)}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
