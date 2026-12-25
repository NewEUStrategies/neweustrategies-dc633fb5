import { createFileRoute } from "@tanstack/react-router";
import { adminPageHead } from "@/lib/adminPageHead";
import { PopupEditorPane } from "@/components/admin/popups/PopupEditorPane";

export const Route = createFileRoute("/admin/popups/$id")({
  head: () =>
    adminPageHead("Edytor popupu", "Treść, wyzwalacz, odbiorcy i wygląd pojedynczego popupu."),
  component: PopupEditorRoute,
});

function PopupEditorRoute() {
  const { id } = Route.useParams();
  return <PopupEditorPane popupId={id} />;
}
