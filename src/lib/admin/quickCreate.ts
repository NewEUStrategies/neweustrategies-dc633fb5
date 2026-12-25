// SZYBKIE TWORZENIE z paska kontekstu panelu. Każda akcja prowadzi do trasy,
// która JUŻ tworzy ten obiekt (`/new`), więc menu nie ma własnej logiki zapisu
// i własnych uprawnień - powtarza tylko bramkę ekranu, do którego prowadzi.
import { CalendarDays, File, GitBranch, Newspaper } from "lucide-react";
import type { AdminNavIcon, AdminNavSearch } from "@/lib/admin/adminNav";
import { canSeeTab } from "@/lib/admin/revenue/hubTabs";

export type QuickCreateAction = {
  id: "post" | "page" | "event" | "journey";
  to: string;
  search?: AdminNavSearch;
  icon: AdminNavIcon;
  labelKey: string;
};

const POST: QuickCreateAction = {
  id: "post",
  to: "/admin/posts/new",
  icon: Newspaper,
  labelKey: "admin.contextBar.newPost",
};
const PAGE: QuickCreateAction = {
  id: "page",
  to: "/admin/pages/new",
  icon: File,
  labelKey: "admin.contextBar.newPage",
};
const EVENT: QuickCreateAction = {
  id: "event",
  to: "/admin/events/new",
  icon: CalendarDays,
  labelKey: "admin.contextBar.newEvent",
};
const JOURNEY: QuickCreateAction = {
  id: "journey",
  to: "/admin/revenue/journeys",
  search: { new: "1" },
  icon: GitBranch,
  labelKey: "admin.nav.newJourney",
};

export function quickCreateActions({
  isAdmin,
  roles,
}: {
  isAdmin: boolean;
  roles: readonly string[];
}): QuickCreateAction[] {
  const isEditor = isAdmin || roles.includes("editor");
  const actions = [POST];
  // Autor pisze wpisy, redakcja także strony. Wydarzenie zakłada wyłącznie
  // administrator: `admin_event_create` odmawia redaktorowi.
  if (isEditor) actions.push(PAGE);
  if (isAdmin) actions.push(EVENT);
  if (canSeeTab("journeys", roles)) actions.push(JOURNEY);
  return actions;
}
