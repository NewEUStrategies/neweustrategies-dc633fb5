// Ekran nie dla tej roli: jedno zdanie zamiast listy, którą RLS zostawiłby pustą.
// Ekran tylko do odczytu: treść zostaje, a nad nią stoi zdanie, kto może ją zmienić -
// inaczej pierwszą wiadomością byłby błąd bazy po wypełnieniu formularza.
//
// Menu takiej pozycji nie pokazuje (`adminNavAccess`), ale adres może przyjść z zakładki
// przeglądarki albo z linku od innej osoby - a „Kupony (0)" wygląda wtedy jak awaria.
// To komunikat, nie zabezpieczenie: dostępu bronią RLS i bramki RPC.
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { missingAdminScreenLevel, readOnlyAdminScreenLevel } from "@/lib/admin/adminNavAccess";

export function AdminAccessGate({ path, children }: { path: string; children: ReactNode }) {
  const { t } = useTranslation();
  const { isAdmin, roles } = useAuth();
  const missing = missingAdminScreenLevel(path, { isAdmin, roles });
  const readOnly = readOnlyAdminScreenLevel(path, { isAdmin, roles });
  if (!missing)
    return (
      <>
        {readOnly ? (
          <p
            role="note"
            data-admin-read-only={readOnly}
            className="m-0 mb-4 flex min-h-9 items-center gap-2 rounded-md bg-muted px-3 py-1.5 text-[13px] text-foreground"
          >
            <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t(`admin.access.readOnly.${readOnly}`)}
          </p>
        ) : null}
        {children}
      </>
    );
  return (
    <section
      role="status"
      data-admin-access-gate={missing}
      className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-card p-0! text-muted-foreground"
      >
        <Lock className="size-4" />
      </span>
      <h1 className="m-0 font-display">{t("admin.access.title")}</h1>
      <p className="m-0 text-pretty text-muted-foreground">{t(`admin.access.${missing}`)}</p>
      <Button asChild variant="outline">
        <Link to="/admin">{t("admin.access.back")}</Link>
      </Button>
    </section>
  );
}
