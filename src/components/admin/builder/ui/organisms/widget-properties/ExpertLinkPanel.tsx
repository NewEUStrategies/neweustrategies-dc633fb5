// Organizm: panel „Powiązany ekspert" współdzielony przez edytory widgetów
// `team-member` i `author-profile-card`. Jedna kontrolka wyboru osoby (baza
// wewnętrzna ekspertów - `ExpertPicker`), odświeżanie danych, link do profilu
// publicznego, odłączenie oraz skrót do utworzenia nowego profilu w adminie.
import { useState } from "react";
import { RefreshCw, ExternalLink, Link2Off, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PropField } from "../../atoms";
import { ExpertPicker } from "@/components/admin/experts/ExpertPicker";
import { fetchExpertHydration, type ExpertHydration } from "@/lib/experts/hydration";

interface Props {
  lang: "pl" | "en";
  authorId: string;
  authorSlug: string;
  /** Wywoływane po wczytaniu danych osoby - edytor mapuje je na swoje pola. */
  onApply: (h: ExpertHydration) => void;
  onClear: () => void;
}

export function ExpertLinkPanel({ lang, authorId, authorSlug, onApply, onClear }: Props) {
  const [busy, setBusy] = useState(false);
  const pl = lang === "pl";

  const load = async (id: string, silent = false) => {
    setBusy(true);
    try {
      const h = await fetchExpertHydration(id);
      if (!h) {
        toast.error(pl ? "Nie znaleziono eksperta" : "Expert not found");
        return;
      }
      onApply(h);
      if (!silent) {
        toast.success(pl ? "Dane eksperta wczytane" : "Expert data loaded", {
          description: pl
            ? "Możesz nadpisać poszczególne pola poniżej."
            : "You can override individual fields below.",
        });
      }
    } catch (err) {
      toast.error(pl ? "Błąd wczytywania" : "Loading error", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-[6px] border border-border/60 bg-muted/30 p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {pl ? "Powiązany ekspert" : "Linked expert"}
      </div>
      <PropField
        label={pl ? "Wybierz z bazy wewnętrznej" : "Pick from the internal base"}
        hint={
          pl
            ? "Wybranie osoby zastąpi dane na karcie danymi z jej profilu. Adresu e-mail nie kopiujemy: wpisz go poniżej, jeśli ma być widoczny na stronie."
            : "Selecting a person replaces the card details with their profile. The email address is not copied: enter it below if it should be visible on the page."
        }
      >
        <ExpertPicker
          lang={lang}
          value={authorId}
          disabled={busy}
          noneLabel={pl ? "- Brak (dane ręczne) -" : "- None (manual) -"}
          onSelect={(e) => void load(e.id)}
          onClear={onClear}
        />
      </PropField>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {authorId && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => void load(authorId, true)}
            disabled={busy}
          >
            <RefreshCw className="mr-1 h-3 w-3" />
            {pl ? "Odśwież dane" : "Refresh data"}
          </Button>
        )}
        <a
          href="/admin/authors"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <UserPlus className="h-3 w-3" />
          {pl ? "Utwórz nowy profil" : "Create new profile"}
        </a>
        {authorId && authorSlug && (
          <a
            href={`/author/${authorSlug}`}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ExternalLink className="h-3 w-3" />
            {pl ? "Zobacz profil publiczny" : "View public profile"}
          </a>
        )}
        {authorId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-muted-foreground"
            onClick={onClear}
            disabled={busy}
          >
            <Link2Off className="mr-1 h-3 w-3" />
            {pl ? "Odłącz" : "Unlink"}
          </Button>
        )}
      </div>
    </div>
  );
}
