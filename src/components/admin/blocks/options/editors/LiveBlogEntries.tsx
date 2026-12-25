// Wpisy relacji na żywo dodaje się poza edytorem - blok trzyma tylko ustawienia.
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import type { BlockFormProps } from "../blockFields";

export function LiveBlogEntries({ block }: BlockFormProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <Link
        to="/admin/live-blog"
        search={{ blockId: block.id }}
        className="text-[13px] font-medium text-foreground underline underline-offset-2"
      >
        {t("blocks.editors.liveBlog.moderate")}
      </Link>
      <p className="text-[11px] leading-snug text-muted-foreground">
        {t("blocks.editors.liveBlog.note")}
      </p>
    </div>
  );
}
