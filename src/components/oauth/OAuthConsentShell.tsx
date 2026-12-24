// Osobno od panelu: ekran oczekiwania trasy (`pendingComponent`) jedzie w paczce
// startowej każdej strony i ciągnąłby cały panel zgody.
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/atoms/Logo";
import {
  LangSwitcherDropdown,
  ThemeToggleWidget,
} from "@/components/builder/organisms/widget-view/chromeWidgets";

interface ConsentShellProps {
  children: React.ReactNode;
}

/** Wspólna oprawa: tło, przełącznik motywu i języka jak w portalu logowania. */
export function ConsentShell({ children }: ConsentShellProps) {
  const { t } = useTranslation();
  return (
    <main className="relative min-h-screen w-full bg-muted/40 dark:bg-background flex items-center justify-center p-4 sm:p-8">
      <div className="absolute top-6 right-6 z-20 flex items-center gap-2">
        <ThemeToggleWidget />
        <LangSwitcherDropdown label={t("mobileDrawer.language")} />
      </div>
      <section className="w-full max-w-md rounded-2xl border border-border bg-card text-card-foreground shadow-lg shadow-foreground/5 p-6 sm:p-8">
        <div className="mb-6 flex justify-center">
          <Logo size="lg" withWordmark={false} />
        </div>
        {children}
      </section>
    </main>
  );
}
