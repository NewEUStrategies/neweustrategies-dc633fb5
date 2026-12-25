// Wejścia do karty SEO encji: wprost na ekranie (studio wydarzenia) albo
// w oknie otwieranym przyciskiem z listy. Sama karta dociąga się dopiero,
// gdy jest potrzebna - listy nie płacą za podgląd ani za analizę.
import { lazy, Suspense, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ensureI18n } from "@/lib/i18n-admin-entity-seo";
import type { SeoEntityType } from "@/lib/seo/entitySeo";
import { requestLeaveConfirmation } from "@/lib/unsavedChanges";
import type { EntitySeoCardProps } from "./EntitySeoCard";
import { EntitySeoSkeleton } from "./EntitySeoSkeleton";

const Card = lazy(() => import("./EntitySeoCard"));

export function EntitySeo(props: EntitySeoCardProps) {
  return (
    <Suspense fallback={<EntitySeoSkeleton />}>
      <Card {...props} />
    </Suspense>
  );
}

export function EntitySeoButton({
  type,
  id,
  name,
}: {
  type: SeoEntityType;
  id: string;
  /** Nazwa encji - w nazwie przycisku i w tytule okna. */
  name: string;
}) {
  ensureI18n();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const dirty = useRef(false);
  const onDirtyChange = useCallback((next: boolean) => {
    dirty.current = next;
  }, []);
  const close = async () => {
    if (dirty.current && !(await requestLeaveConfirmation())) return;
    dirty.current = false;
    setOpen(false);
  };
  const label = t("adminEntitySeo.open", { name });
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
      >
        {t("adminEntitySeo.title")}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : void close())}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader className="px-6 sm:px-0 sm:pr-8">
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>{t("adminEntitySeo.dialogDescription")}</DialogDescription>
          </DialogHeader>
          <EntitySeo type={type} id={id} onDirtyChange={onDirtyChange} />
        </DialogContent>
      </Dialog>
    </>
  );
}
