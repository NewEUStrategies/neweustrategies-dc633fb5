// Trasa panelu konfiguracji silnika rekomendacji.
//
// Plik trasy trzyma WYŁĄCZNIE rejestrację, granice błędu i kompozycję
// organizmu - treść panelu mieszka w `components/admin/postExperience`,
// a reguły w `lib/relatedPosts/panelRules` oraz `lib/admin/panelDraft`.
import { createFileRoute } from "@tanstack/react-router";
import { adminPageHead } from "@/lib/adminPageHead";
import { RouteErrorFallback } from "@/components/molecules/RouteErrorFallback";
import { RelatedPostsNotFound } from "@/components/admin/postExperience/molecules/RelatedPostsNotFound";
import { RelatedPostsSettingsPanel } from "@/components/admin/postExperience/organisms/RelatedPostsSettingsPanel";

export const Route = createFileRoute("/admin/related-posts")({
  head: () =>
    adminPageHead(
      "Powiązane wpisy",
      "Wygląd sekcji powiązanych wpisów i wagi doboru rekomendacji.",
    ),
  component: RelatedPostsSettingsPanel,
  notFoundComponent: () => <RelatedPostsNotFound />,
  errorComponent: (props) => <RouteErrorFallback {...props} variant="admin" />,
});
