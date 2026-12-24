// Przełącznik widoków strony /messages. To odnośniki, nie zakładki ARIA: każdy
// widok ma własny adres, a aktywny jest bieżącą stroną.
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import type { MessagesView } from "@/lib/chat/messagesSearch";
import { TOUCH_ROW } from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";
import "@/lib/i18n-chat";

export interface InboxViewItem {
  id: MessagesView;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

export interface InboxViewsProps {
  items: readonly InboxViewItem[];
  active: MessagesView;
  className?: string;
}

export function InboxViews({ items, active, className }: InboxViewsProps) {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t("chat.inbox.views")}
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[6px] border border-border/60 bg-muted/40 p-1 text-[13px] sm:text-sm",
        className,
      )}
    >
      {items.map(({ id, label, icon: Icon, badge = 0 }) => (
        <Link
          key={id}
          from="/messages"
          to="/messages"
          search={(prev) => ({ ...prev, view: id === "chats" ? undefined : id })}
          replace
          aria-current={active === id ? "page" : undefined}
          className={cn(
            TOUCH_ROW,
            "inline-flex shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 sm:px-3.5 pointer-coarse:min-h-9 font-medium no-underline transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            active === id
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:bg-background/50 hover:text-foreground",
          )}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {label}
          {badge > 0 && (
            <span
              className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-[6px] bg-brand px-1 text-[10px] font-semibold leading-none text-brand-foreground"
              aria-label={t("chat.unread", { count: badge })}
            >
              {badge > 99 ? "99+" : badge}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
