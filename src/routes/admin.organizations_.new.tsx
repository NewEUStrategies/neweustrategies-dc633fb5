// Panel: pełnoekranowa strona tworzenia nowej organizacji członkowskiej.
// Kompaktowy, premium layout w duchu strony publicznej - bez modala.
import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Building2, Save, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FloatingInput } from "@/components/ui/floating-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AdminOnlyNotice } from "@/components/admin/billing/AdminOnlyNotice";
import { useAdminOnly } from "@/components/admin/billing/useAdminOnly";
import { useMembershipTiers, tierName, type MembershipTierRow } from "@/lib/billing/tiers";
import { createOrganization } from "@/lib/admin/membership-admin";
import { ensureI18n as ensureAdminOrganizationsI18n } from "@/lib/i18n-admin-organizations";
import {
  TEAM_TIER_MAX_SEATS,
  isTeamSeatsMaxError,
  organizationTierOptions,
  teamSeatLimitRejected,
} from "@/lib/organizations/teamSeats";
import { TeamSeatCapNotice } from "@/components/admin/organizations/TeamSeatCapNotice";

export const Route = createFileRoute("/admin/organizations_/new")({
  component: AdminOrganizationNewPage,
});

type Lang = "pl" | "en";
const tr = (lang: Lang) => (pl: string, en: string) => (lang === "pl" ? pl : en);

function AdminOrganizationNewPage() {
  // Słownik organizacji (komunikaty reguły Zespołu) w chunku trasy, nie w entry.
  ensureAdminOrganizationsI18n();
  const { t, i18n } = useTranslation();
  const lang: Lang = i18n.language === "en" ? "en" : "pl";
  const L = tr(lang);
  const navigate = useNavigate();

  const allowed = useAdminOnly();
  const tiersQ = useMembershipTiers();
  const tiers: MembershipTierRow[] = useMemo(() => tiersQ.data ?? [], [tiersQ.data]);
  // Progi organizacyjne (`corporate_seats` albo ranga >= 30) - z Zespołem (I9b).
  const tierOptions = useMemo<MembershipTierRow[]>(() => organizationTierOptions(tiers), [tiers]);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [tierKey, setTierKey] = useState("corporate");
  const [seatsLimit, setSeatsLimit] = useState(5);
  const [description, setDescription] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [sector, setSector] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [note, setNote] = useState("");

  // Zespół 3-20 miejsc (cennik v6.2): powyżej 20 baza odrzuci zapis - formularz
  // blokuje go wcześniej i mówi, że to Enterprise (odrzucenie, nie przycięcie).
  const teamCapRejected = teamSeatLimitRejected({ tierKey, seatsLimit }, null);
  const canSubmit =
    name.trim().length > 0 &&
    tierKey.length > 0 &&
    seatsLimit >= 1 &&
    seatsLimit <= 500 &&
    !teamCapRejected;

  const create = useMutation({
    mutationFn: () =>
      createOrganization({
        name: name.trim(),
        tier_key: tierKey,
        seats_limit: seatsLimit,
        contact_email: contactEmail.trim() || null,
        note: note.trim() || null,
        slug: slug.trim() || null,
        description: description.trim() || null,
        website_url: websiteUrl.trim() || null,
        sector: sector.trim() || null,
        city: city.trim() || null,
        country: country.trim() || null,
      }),
    onSuccess: (org) => {
      toast.success(L("Utworzono organizację", "Organization created"));
      void navigate({ to: "/admin/organizations/$id", params: { id: org.id } });
    },
    onError: (err: Error) =>
      toast.error(
        isTeamSeatsMaxError(err.message)
          ? t("adminOrganizations.teamCap.rejected", { max: TEAM_TIER_MAX_SEATS })
          : err.message,
      ),
  });

  // Zapis odrzuci baza (RLS: administrator) - mówimy to przed wypełnieniem formularza.
  if (!allowed) {
    return (
      <div className="mx-auto max-w-5xl p-5">
        <AdminOnlyNotice />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm" className="h-8">
            <Link to="/admin/organizations">
              <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              {L("Wróć", "Back")}
            </Link>
          </Button>
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold">
              <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
              {L("Nowa organizacja", "New organization")}
            </h1>
            <p className="text-xs text-muted-foreground">
              {L(
                "Utwórz członkostwo korporacyjne / partnerstwo. Markę i logo skonfigurujesz po utworzeniu.",
                "Create a corporate / partner membership. Branding and logos are configured after creation.",
              )}
            </p>
          </div>
        </div>
        <Button
          size="sm"
          className="h-8"
          disabled={!canSubmit || create.isPending}
          onClick={() => create.mutate()}
        >
          <Save className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {create.isPending ? L("Zapisywanie...", "Saving...") : L("Utwórz", "Create")}
        </Button>
      </header>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <Card title={L("Podstawowe dane", "Basic details")}>
            <div className="grid gap-3">
              <FloatingInput
                label={L("Nazwa organizacji", "Organization name")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <FloatingInput
                  label={L("Slug (URL) - mała litera, myślniki", "Slug (URL) - lowercase, hyphens")}
                  value={slug}
                  onChange={(e) =>
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))
                  }
                />
                <FloatingInput
                  label={L("Sektor / branża", "Sector / industry")}
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                />
              </div>
              <Field label={L("Krótki opis", "Short description")}>
                <Textarea
                  aria-label={L("Krótki opis", "Short description")}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={L(
                    "Kilka zdań o organizacji...",
                    "A few sentences about the organization...",
                  )}
                  className="min-h-20 text-sm"
                />
              </Field>
            </div>
          </Card>

          <Card title={L("Kontakt i adres", "Contact & location")}>
            <div className="grid gap-3 md:grid-cols-2">
              <FloatingInput
                label={L("E-mail kontaktowy", "Contact email")}
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
              <FloatingInput
                label={L("Strona www", "Website")}
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
              />
              <FloatingInput
                label={L("Miasto", "City")}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <FloatingInput
                label={L("Kraj", "Country")}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </div>
          </Card>

          <Card title={L("Notatka wewnętrzna", "Internal note")}>
            <Textarea
              aria-label={L("Notatka wewnętrzna", "Internal note")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={L("Widoczna tylko dla administracji.", "Visible only to admins.")}
              className="min-h-16 text-sm"
            />
          </Card>
        </div>

        <aside className="space-y-4">
          <Card title={L("Członkostwo", "Membership")}>
            <div className="space-y-3">
              <Field label={L("Warstwa", "Tier")}>
                <Select value={tierKey} onValueChange={setTierKey}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder={L("Wybierz warstwę", "Select tier")} />
                  </SelectTrigger>
                  <SelectContent>
                    {tierOptions.map((tier) => (
                      <SelectItem key={tier.key} value={tier.key}>
                        {tier.key} ({tierName(tier, lang)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <FloatingInput
                label={L("Limit miejsc", "Seat limit")}
                type="number"
                min={1}
                max={500}
                value={seatsLimit}
                onChange={(e) =>
                  setSeatsLimit(Math.max(1, Math.min(500, Number(e.target.value) || 1)))
                }
                error={
                  teamCapRejected
                    ? t("adminOrganizations.teamCap.aboveMax", {
                        max: TEAM_TIER_MAX_SEATS,
                        requested: seatsLimit,
                      })
                    : null
                }
              />
              {/* Odmowę niesie pole (`error` = alert powiązany z polem); notka
                  dokłada ostrzeżenie o minimum v6.2. */}
              <TeamSeatCapNotice
                tierKey={tierKey}
                requestedSeats={seatsLimit}
                base={null}
                activeSeats={null}
                showRejection={false}
              />
              <div className="rounded-md border border-dashed border-border/70 bg-muted/30 p-3 text-[11px] text-muted-foreground">
                <Building2 className="mb-1 h-3.5 w-3.5" aria-hidden="true" />
                {L(
                  "Po utworzeniu przejdziesz do pełnej strony organizacji, gdzie skonfigurujesz kolory marki, logo (pionowe/poziome, jasne/ciemne) oraz zaprosisz konta na miejsca.",
                  "After creating, you'll be taken to the full organization page to configure brand colors, logos (vertical/horizontal, light/dark) and invite seat accounts.",
                )}
              </div>
            </div>
          </Card>
        </aside>
      </section>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border/60 bg-card/40 p-4">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint ? <p className="text-[10px] text-muted-foreground/70">{hint}</p> : null}
    </div>
  );
}
