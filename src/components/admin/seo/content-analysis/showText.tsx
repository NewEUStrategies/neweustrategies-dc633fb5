// „Pokaż w tekście": przycisk przy fragmencie i droga do kanwy edytora.
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Search } from "@/lib/lucide-shim";

type ShowText = (text: string) => Promise<boolean>;

/** `null` - ekran bez edytora (np. karta SEO wydarzenia): przycisku nie ma. */
export const ShowTextContext = createContext<ShowText | null>(null);

export function ShowTextButton({ text }: { text: string }) {
  const { t } = useTranslation();
  const show = useContext(ShowTextContext);
  if (!show) return null;
  return (
    <button
      type="button"
      className="shrink-0 rounded-[4px] text-muted-foreground transition-colors hover:text-foreground"
      aria-label={t("adminContentAnalysis.ui.showInText", { text })}
      title={t("adminContentAnalysis.ui.show")}
      onClick={() => {
        // Brak fragmentu na kanwie kończy się wyjaśnieniem, nie martwym przyciskiem.
        void show(text).then((found) => {
          if (!found) toast.info(t("adminContentAnalysis.ui.notInText"));
        });
      }}
    >
      <Search className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
