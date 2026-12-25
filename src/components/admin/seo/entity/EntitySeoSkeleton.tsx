import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui/skeleton";

/** Miejsce karty SEO, zanim dociągnie się kod albo dane. */
export function EntitySeoSkeleton() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-4" role="status">
      <span className="sr-only">{t("admin.loading")}</span>
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
