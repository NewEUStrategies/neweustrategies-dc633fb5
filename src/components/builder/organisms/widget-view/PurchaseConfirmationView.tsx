// Widget "purchase-confirmation" - sekcja potwierdzenia po zakupie.
// Pokazuje status zakupu, datę końca dostępu (lub datę odnowienia) oraz
// przycisk do portalu klienta operatora płatności (metoda płatności, faktury,
// anulowanie). Dane pochodzą z tabeli subskrypcji (filtr środowiska) i
// zamówień użytkownika; w builderze renderuje się deterministyczny podgląd,
// żeby redakcja widziała układ bez własnego zakupu. Nagłówek i opis zależą od
// stanu zakupu - strona nie obiecuje dostępu, którego czytelnik nie ma.
// i18n PL/EN, tokeny motywu (dark/light), 6px rounding, SSR-safe.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Clock,
  Loader2,
  LogIn,
  FileText,
  RefreshCw,
  ShieldCheck,
} from "@/lib/lucide-shim";
import type { WidgetContent } from "@/lib/builder/types";
import { useBuilderMode } from "@/lib/content-model/editorCanvas";
import { useAuth } from "@/hooks/useAuth";
import { billingKeys } from "@/lib/billing/keys";
import { fetchMyStripeSubscription } from "@/lib/billing/subscriptionQueries";
import { fetchMyOrders } from "@/lib/billing/queries";
import {
  buildPurchaseSummary,
  daysLeft,
  formatAccessDate,
  type PurchaseSummary,
} from "@/lib/billing/purchaseConfirmation";
import { formatMoney } from "@/lib/billing/types";
import { getStripeEnvironmentSafe } from "@/lib/stripe";
import { createStripePortalSession } from "@/utils/payments.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AppLink } from "@/components/atoms/AppLink";
import { realHref } from "@/lib/content/linkAddress";
import { getBool, getStr, type Lang } from "./frame";

const COPY = {
  pl: {
    states: {
      active: {
        heading: "Dziękujemy za zakup",
        body: "Dostęp jest już aktywny na Twoim koncie. Potwierdzenie wysłaliśmy również e-mailem.",
      },
      pending: {
        heading: "Czekamy na potwierdzenie płatności",
        body: "Nie widzimy jeszcze opłaconego zakupu na tym koncie. Jeśli właśnie płacisz, dostęp pojawi się tu sam, zwykle w kilkanaście sekund.",
      },
      guest: {
        heading: "Zaloguj się, aby zobaczyć swój zakup",
        body: "Szczegóły dostępu pokazujemy po zalogowaniu na konto, na którym kupujesz.",
      },
      expired: { heading: "Twój zakup", body: "" },
      checking: { heading: "Sprawdzamy Twój zakup", body: "" },
    },
    accessTitle: "Dostęp",
    renewsOn: "Odnawia się",
    endsOn: "Dostęp do",
    lifetime: "Dostęp bezterminowy",
    daysLeft: (n: number) => (n === 1 ? "pozostał 1 dzień" : `pozostało ${n} dni`),
    expired: "Okres dostępu dobiegł końca",
    portal: "Portal klienta",
    portalHint: "Metoda płatności, faktury i anulowanie - w panelu operatora płatności.",
    portalError: "Nie udało się otworzyć portalu klienta. Spróbuj ponownie.",
    orders: "Historia zamówień",
    profile: "Moje konto",
    continue: "Wróć do czytania",
    reference: "Numer transakcji",
    secure: "Płatność obsługuje certyfikowany operator - nie przechowujemy danych karty.",
    subscription: "Subskrypcja",
    oneTime: "Zakup jednorazowy",
    signIn: "Zaloguj się",
  },
  en: {
    states: {
      active: {
        heading: "Thank you for your purchase",
        body: "Your access is already active. We have also sent a confirmation by e-mail.",
      },
      pending: {
        heading: "Waiting for payment confirmation",
        body: "We do not see a paid purchase on this account yet. If you are paying right now, access will appear here on its own, usually within seconds.",
      },
      guest: {
        heading: "Sign in to see your purchase",
        body: "Access details are shown after you sign in to the account you buy with.",
      },
      expired: { heading: "Your purchase", body: "" },
      checking: { heading: "Checking your purchase", body: "" },
    },
    accessTitle: "Access",
    renewsOn: "Renews on",
    endsOn: "Access until",
    lifetime: "Lifetime access",
    daysLeft: (n: number) => (n === 1 ? "1 day left" : `${n} days left`),
    expired: "The access period has ended",
    portal: "Customer portal",
    portalHint: "Payment method, invoices and cancellation - in the payment provider portal.",
    portalError: "Could not open the customer portal. Please try again.",
    orders: "Order history",
    profile: "My account",
    continue: "Back to reading",
    reference: "Transaction ID",
    secure: "Payments are handled by a certified provider - we never store card data.",
    subscription: "Subscription",
    oneTime: "One-time purchase",
    signIn: "Sign in",
  },
} as const;

const DEMO: PurchaseSummary = {
  kind: "subscription",
  status: "active",
  accessEndsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  renews: true,
  expired: false,
  portalAvailable: true,
  reference: "sub_demo_0000",
  amountCents: null,
  currency: null,
};

type PurchaseState = keyof (typeof COPY)["pl"]["states"];

/** Webhook operatora dociera po powrocie z płatności - tyle razy pytamy ponownie. */
const RECHECK_EVERY_MS = 5_000;
const RECHECK_LIMIT = 24;

function currentPath(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.pathname}${window.location.search}`;
}

function purchaseState(summary: PurchaseSummary): PurchaseState {
  if (summary.kind === "none" || summary.status === "processing") return "pending";
  return summary.expired ? "expired" : "active";
}

function locStr(c: WidgetContent, base: string, lang: Lang): string {
  return getStr(c, `${base}_${lang}`) || getStr(c, `${base}_pl`) || getStr(c, `${base}_en`);
}

export function PurchaseConfirmationView({ c, lang }: { c: WidgetContent; lang: Lang }) {
  const copy = COPY[lang];
  const inBuilder = useBuilderMode() !== null;
  const { session, loading: authLoading } = useAuth();
  const uid = session?.user?.id;
  const environment = getStripeEnvironmentSafe();
  const [portalPending, setPortalPending] = useState(false);

  const showAccessEnd = getBool(c, "showAccessEnd", true);
  const showPortalLink = getBool(c, "showPortalLink", true);
  const showOrdersLink = getBool(c, "showOrdersLink", true);
  const showReference = getBool(c, "showReference", true);
  const showSecureNote = getBool(c, "showSecureNote", true);
  const accent = getStr(c, "accentColor");
  // Pusty/niebezpieczny adres = brak CTA (fallback "" zamiast "#"), więc sama
  // etykieta nie tworzy odnośnika na górę strony.
  const extraHref = realHref(c.href);
  const extraLabel = locStr(c, "ctaLabel", lang);

  const subQ = useQuery({
    queryKey: billingKeys.myStripeSubscription(uid, environment),
    queryFn: fetchMyStripeSubscription,
    enabled: !inBuilder && !!session,
  });
  const ordersQ = useQuery({
    queryKey: billingKeys.myOrders(uid),
    queryFn: fetchMyOrders,
    enabled: !inBuilder && !!session,
  });

  const summary = useMemo<PurchaseSummary>(() => {
    if (inBuilder) return DEMO;
    return buildPurchaseSummary({
      subscription: subQ.data ?? null,
      order: (ordersQ.data ?? [])[0] ?? null,
    });
  }, [inBuilder, subQ.data, ordersQ.data]);

  const openPortal = async () => {
    setPortalPending(true);
    try {
      const result = await createStripePortalSession({
        data: {
          environment,
          returnPath: currentPath(),
        },
      });
      if ("error" in result && result.error) {
        toast.error(copy.portalError);
        return;
      }
      // Operator zwraca albo `overviewUrl` (deep link), albo samo `url`.
      const url =
        ("overviewUrl" in result ? result.overviewUrl : null) ??
        ("url" in result ? result.url : null);

      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error(copy.portalError);
    } finally {
      setPortalPending(false);
    }
  };

  const accentStyle: CSSProperties = accent ? { color: accent } : {};
  const endsLabel = formatAccessDate(summary.accessEndsAt, lang);
  const left = daysLeft(summary.accessEndsAt);
  const loading = !inBuilder && (session ? subQ.isLoading || ordersQ.isLoading : authLoading);
  const state: PurchaseState = loading
    ? "checking"
    : !inBuilder && !session
      ? "guest"
      : purchaseState(summary);

  const { refetch: refetchSubscription } = subQ;
  const { refetch: refetchOrders } = ordersQ;
  useEffect(() => {
    if (state !== "pending") return;
    let left = RECHECK_LIMIT;
    const timer = setInterval(() => {
      void refetchSubscription();
      void refetchOrders();
      left -= 1;
      if (left <= 0) clearInterval(timer);
    }, RECHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [state, refetchSubscription, refetchOrders]);

  // Teksty redakcji: `heading`/`body` opisują aktywny dostęp (tak było od
  // początku), pozostałe dwa stany mają własne pola.
  const custom: Partial<Record<PurchaseState, { heading: string; body: string }>> = {
    active: { heading: locStr(c, "heading", lang), body: locStr(c, "body", lang) },
    pending: { heading: locStr(c, "pendingHeading", lang), body: locStr(c, "pendingBody", lang) },
    guest: { heading: locStr(c, "guestHeading", lang), body: locStr(c, "guestBody", lang) },
  };
  const heading = custom[state]?.heading || copy.states[state].heading;
  const body = custom[state]?.body || copy.states[state].body;
  const StateIcon = state === "active" ? CheckCircle2 : state === "guest" ? LogIn : Clock;
  const hasAccess = state === "active" || state === "expired";
  const reference = showReference ? summary.reference : null;
  const amount =
    summary.amountCents !== null && summary.currency
      ? formatMoney(summary.amountCents, summary.currency, lang)
      : null;

  return (
    <section
      className="rounded-[6px] border border-border/60 bg-card/80 p-6 shadow-sm sm:p-8"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <span
          className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary"
          data-icon-inherit=""
          style={accentStyle}
        >
          <StateIcon className="h-8 w-8" aria-hidden />
        </span>
        <h2 className="font-display text-2xl font-bold text-foreground">{heading}</h2>
        {body ? <p className="max-w-prose text-sm text-muted-foreground">{body}</p> : null}
      </div>

      {loading ? (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        </div>
      ) : null}

      {showAccessEnd && hasAccess ? (
        <div className={reference ? "mt-6 grid gap-3 sm:grid-cols-2" : "mt-6 grid gap-3"}>
          <div className="rounded-[6px] border border-border/60 bg-muted/20 p-4">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <CalendarCheck className="h-3.5 w-3.5" aria-hidden />
              {copy.accessTitle}
            </div>
            <p className="mt-2 text-base font-semibold text-foreground">
              {summary.expired
                ? copy.expired
                : endsLabel
                  ? `${summary.renews ? copy.renewsOn : copy.endsOn} ${endsLabel}`
                  : copy.lifetime}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="rounded-[6px]">
                {summary.kind === "subscription" ? copy.subscription : copy.oneTime}
              </Badge>
              {summary.renews ? (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <RefreshCw className="h-3 w-3" aria-hidden />
                  {left !== null ? copy.daysLeft(left) : null}
                </span>
              ) : left !== null && !summary.expired ? (
                <span className="text-xs text-muted-foreground">{copy.daysLeft(left)}</span>
              ) : null}
            </div>
            {amount ? <p className="mt-2 text-sm text-muted-foreground">{amount}</p> : null}
          </div>

          {reference ? (
            <div className="rounded-[6px] border border-border/60 bg-muted/20 p-4">
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <FileText className="h-3.5 w-3.5" aria-hidden />
                {copy.reference}
              </div>
              <p className="mt-2 break-all font-mono text-sm text-foreground">{reference}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {showPortalLink && (summary.portalAvailable || inBuilder) ? (
          <Button
            type="button"
            onClick={inBuilder ? undefined : openPortal}
            disabled={portalPending}
            className="h-12 rounded-[6px]"
          >
            {portalPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <CreditCard className="mr-2 h-4 w-4" aria-hidden />
            )}
            {copy.portal}
            <ExternalLink className="ml-2 h-3.5 w-3.5" aria-hidden />
          </Button>
        ) : null}
        {extraHref && extraLabel ? (
          <Button asChild variant="outline" className="h-12 rounded-[6px]">
            <AppLink href={extraHref}>
              {extraLabel}
              <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
            </AppLink>
          </Button>
        ) : null}
        {showOrdersLink && state !== "guest" ? (
          <Button asChild variant="outline" className="h-12 rounded-[6px]">
            {/* Zamówienia i historia płatności to od 06.08 jedna strona (§11). */}
            <Link to="/profile/payments">{copy.orders}</Link>
          </Button>
        ) : null}
        {state === "guest" ? (
          <Button asChild className="h-12 rounded-[6px]">
            {/* Po zalogowaniu czytelnik wraca na tę stronę. */}
            <Link to="/login" search={{ next: currentPath() }}>
              {copy.signIn}
            </Link>
          </Button>
        ) : (
          <Button asChild variant="ghost" className="h-12 rounded-[6px]">
            <Link to="/profile">{copy.profile}</Link>
          </Button>
        )}
      </div>

      {showSecureNote ? (
        <p className="mt-4 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
          {showPortalLink ? `${copy.portalHint} ${copy.secure}` : copy.secure}
        </p>
      ) : null}
    </section>
  );
}
