// „Do zrobienia": kolejki, w których ktoś czeka na redakcję, z odnośnikiem do miejsca,
// gdzie się je zamyka. Zero nie jest zadaniem, więc pozycja z zerem się nie pokazuje.
// Liczby pochodzą z odczytów, które kokpit i menu i tak wykonują - bez nowych zapytań.
//
// WIERSZ MA STAŁĄ WYSOKOŚĆ także w trakcie odczytu i wtedy, gdy nic nie czeka: stoi nad
// całym pulpitem, więc jego pojawienie się przesuwałoby każdą sekcję pod spodem.
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  MessageCircle,
  MessagesSquare,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AdminNavIcon } from "@/lib/admin/adminNav";

export type DashboardAttentionProps = {
  overdueTasks?: number;
  pendingComments?: number;
  clubQueue?: number;
  isPending?: boolean;
};

export function DashboardAttention({
  overdueTasks = 0,
  pendingComments = 0,
  clubQueue = 0,
  isPending = false,
}: DashboardAttentionProps) {
  const { t } = useTranslation();
  const items: { key: string; to: string; icon: AdminNavIcon; count: number }[] = [
    { key: "overdueTasks", to: "/admin/crm", icon: CalendarClock, count: overdueTasks },
    { key: "pendingComments", to: "/admin/comments", icon: MessageCircle, count: pendingComments },
    { key: "clubQueue", to: "/admin/community/clubs", icon: MessagesSquare, count: clubQueue },
  ].filter((item) => item.count > 0);
  if (items.length === 0)
    return (
      <p
        aria-hidden={isPending || undefined}
        className="m-0 flex h-11 items-center gap-2.5 rounded-lg border border-border px-3 text-sm text-muted-foreground"
      >
        {isPending ? null : (
          <>
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            {t("adminDashboard.attention.empty")}
          </>
        )}
      </p>
    );

  return (
    <nav aria-label={t("adminDashboard.attention.title")}>
      <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ key, to, icon: Icon, count }) => (
          <li key={key}>
            <Link
              to={to}
              className="flex h-11 items-center gap-2.5 rounded-lg border border-border bg-card px-3 text-sm transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon className="size-4 shrink-0 text-brand-ink dark:text-brand" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">
                {t(`adminDashboard.attention.${key}`, { count })}
              </span>
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
