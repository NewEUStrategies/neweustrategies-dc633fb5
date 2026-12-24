import { createFileRoute } from "@tanstack/react-router";
import { adminPageHead } from "@/lib/adminPageHead";
import { MediaManager } from "@/components/admin/media/MediaManager";

export const Route = createFileRoute("/admin/media")({
  head: () => adminPageHead("Media", "Biblioteka plików: foldery, obrazy, dokumenty i nagrania."),
  component: MediaManager,
});
