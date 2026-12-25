// Przełącznik środowiska operatora nad listą zamówień. Tabela zamówień trzyma
// piaskownicę i produkcję razem, więc bez zawężenia liczniki i strony mieszały
// zakupy testowe z prawdziwymi.
import { useTranslation } from "react-i18next";
import type { StripeEnv } from "@/lib/stripe";
import "@/lib/i18n-admin-billing";

/** Oba środowiska operatora - lista jest zamknięta po stronie bazy (NOT NULL). */
const ENVIRONMENTS = ["sandbox", "live"] as const;

export function OrderEnvironmentSwitch({
  value,
  onChange,
}: {
  value: StripeEnv;
  onChange: (next: StripeEnv) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("adminBilling.environment")}>
      {ENVIRONMENTS.map((environment) => (
        <button
          key={environment}
          type="button"
          onClick={() => onChange(environment)}
          aria-pressed={value === environment}
          className={`rounded-[6px] border px-3 py-1.5 text-[0.8125rem] transition-colors ${
            value === environment
              ? "border-primary bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:text-foreground"
          }`}
        >
          {environment === "sandbox"
            ? t("adminBilling.testEnvironment")
            : t("adminBilling.liveEnvironment")}
        </button>
      ))}
    </div>
  );
}
