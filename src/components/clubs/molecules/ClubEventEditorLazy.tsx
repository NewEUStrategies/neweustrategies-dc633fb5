// Formularz spotkania ładowany dopiero po kliknięciu. Kalendarz, szyna huba
// i strona spotkania biorą go stąd, więc czytelnik nie pobiera ani tego kodu,
// ani zapytania o agendę.
import { lazy, Suspense, type ComponentProps } from "react";

const ClubEventEditor = lazy(() =>
  import("@/components/clubs/molecules/ClubEventEditor").then((m) => ({
    default: m.ClubEventEditor,
  })),
);

export function ClubEventEditorLazy(props: ComponentProps<typeof ClubEventEditor>) {
  return (
    <Suspense fallback={null}>
      <ClubEventEditor {...props} />
    </Suspense>
  );
}
