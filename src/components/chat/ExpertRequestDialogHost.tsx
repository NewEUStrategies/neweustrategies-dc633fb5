// Jeden na całą aplikację (`__root.tsx`): nasłuchuje szyny i pokazuje okno zapytania.
import { lazy, Suspense, useEffect, useState } from "react";
import {
  subscribeExpertRequestDialog,
  type ExpertRequestPrefill,
} from "@/lib/chat/expertRequestDialogBus";

const ExpertRequestDialog = lazy(() =>
  import("./ExpertRequestDialog").then((m) => ({ default: m.ExpertRequestDialog })),
);

export function ExpertRequestDialogHost() {
  const [prefill, setPrefill] = useState<ExpertRequestPrefill | null>(null);
  useEffect(() => subscribeExpertRequestDialog(setPrefill), []);
  if (!prefill) return null;
  return (
    <Suspense fallback={null}>
      <ExpertRequestDialog
        open
        onOpenChange={(open) => {
          if (!open) setPrefill(null);
        }}
        prefill={prefill}
      />
    </Suspense>
  );
}
