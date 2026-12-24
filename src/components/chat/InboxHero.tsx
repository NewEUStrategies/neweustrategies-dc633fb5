// Prawy panel strony /messages, gdy żadna rozmowa nie jest wybrana.
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { SquarePen, UsersRound } from "lucide-react";
import "@/lib/i18n-chat";

export interface InboxHeroProps {
  onNewMessage: () => void;
  onNewCircle: () => void;
}

export function InboxHero({ onNewMessage, onNewCircle }: InboxHeroProps) {
  const { t } = useTranslation();
  return (
    <div className="chat-hero-surface flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="relative h-24 w-32" aria-hidden>
        <span
          className="chat-hero-bubble absolute left-0 top-6 h-10 w-16 rounded-[10px] rounded-bl-[3px] bg-muted shadow-sm"
          style={{ "--hero-rot": "-4deg" } as CSSProperties}
        />
        <span
          className="chat-hero-bubble absolute right-0 top-0 h-10 w-20 rounded-[10px] rounded-br-[3px] shadow-sm"
          style={
            {
              "--hero-rot": "3deg",
              "--hero-delay": "0.6s",
              background: "linear-gradient(135deg, var(--chat-user-from), var(--chat-user-to))",
            } as CSSProperties
          }
        />
        <span
          className="chat-hero-bubble absolute bottom-0 left-8 h-8 w-14 rounded-[10px] rounded-bl-[3px] bg-background shadow-sm ring-1 ring-border/60"
          style={{ "--hero-rot": "-2deg", "--hero-delay": "1.1s" } as CSSProperties}
        />
      </div>
      <div>
        <h2 className="text-lg font-bold tracking-tight">{t("chat.emptyHero.title")}</h2>
        <p className="mx-auto mt-1 max-w-[320px] text-sm text-muted-foreground">
          {t("chat.emptyHero.subtitle")}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onNewMessage}
          className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-brand px-4 pointer-coarse:min-h-11 text-[13px] font-medium text-brand-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-safe:transition-transform motion-safe:hover:scale-[1.03]"
        >
          <SquarePen className="h-3.5 w-3.5" aria-hidden />
          {t("chat.emptyHero.cta")}
        </button>
        <button
          type="button"
          onClick={onNewCircle}
          className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-border/60 bg-background px-4 pointer-coarse:min-h-11 text-[13px] font-medium shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UsersRound className="h-3.5 w-3.5" aria-hidden />
          {t("chat.emptyHero.ctaGroup")}
        </button>
      </div>
    </div>
  );
}
