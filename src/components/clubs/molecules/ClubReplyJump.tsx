// Skrót do kompozytora na telefonie i tablecie.
//
// Pole odpowiedzi stoi pod całą dyskusją, czyli przy kilkunastu wypowiedziach
// kilka ekranów niżej. Przycisk jest widoczny tylko wtedy, gdy kompozytora NIE
// ma na ekranie - obok widocznego pola byłby drugim przyciskiem do tego samego.
//
// Stoi po LEWEJ, bo prawy dolny róg zajmują awatary zwiniętych rozmów
// (`MinimizedChats`), a nad dolną belką - dzięki rezerwacji `--mbb-reserve`.
//
// Własny obserwator zamiast wspólnego haka: hak podpina się raz przy montażu
// strony, a kompozytor pojawia się dopiero po wczytaniu wątku.
import { useEffect, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ClubReplyJump({
  composerRef,
  onJump,
}: {
  composerRef: RefObject<HTMLElement | null>;
  onJump: () => void;
}) {
  const { t } = useTranslation();
  // `false` do pierwszego pomiaru: bez obserwatora nie wiemy, czy pole widać,
  // a przycisk zasłaniający treść „na zapas" jest gorszy niż jego brak.
  const [offscreen, setOffscreen] = useState(false);

  useEffect(() => {
    const node = composerRef.current;
    if (node === null || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const latest = entries.at(-1);
      if (latest !== undefined) setOffscreen(!latest.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [composerRef]);

  if (!offscreen) return null;

  return (
    <Button
      type="button"
      onClick={onJump}
      className="fixed left-3 z-30 shadow-lg lg:hidden"
      style={{ bottom: "calc(var(--mbb-reserve, 0px) + var(--wd-panel-space, 0px) + 0.75rem)" }}
    >
      <PenLine aria-hidden="true" />
      {t("club.writeReply")}
    </Button>
  );
}
