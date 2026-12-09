import { XIcon } from "@/components/atoms/XIcon";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Eye,
  Pencil,
  Mail,
  MapPin,
  Briefcase,
  ShieldCheck,
  Receipt,
  Bookmark,
  Users,
  Award,
  Activity,
  Tag,
  Globe,
  ExternalLink,
  Camera,
  Image as ImageIcon,
  Loader2,
  // Twitter removed
  Phone,
  Heart,
  Crown,
  UserPlus,
  MessageCircle,
  Flag,
  BellPlus,
} from "lucide-react";
import { Linkedin } from "@/lib/icons/brandIcons";

import { useAuth } from "@/hooks/useAuth";
import { BrandIcon } from "@/components/atoms/BrandIcon";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProfileEditor } from "@/lib/profile/useProfileEditor";
import { InlineText } from "@/components/profile/inline/InlineText";
import { InlineTextarea } from "@/components/profile/inline/InlineTextarea";
import {
  ExperienceSection,
  EducationSection,
  SkillsSection,
  AwardsSection,
  CvSection,
} from "@/components/profile/sections/ProfileExtraSections";
import { ProfileIntentSection } from "@/components/profile/sections/ProfileIntentSection";
import { cn } from "@/lib/utils";
import { htmlToPlainText } from "@/lib/sanitizePure";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { useTheme } from "@/components/ThemeProvider";
import { ensureI18n as ensureProfileI18n } from "@/lib/i18n-profile";
import { ensureI18n as ensureProfileExtras2I18n } from "@/lib/i18n-profile-extras2";
import { ensureI18n as ensureProfileIntentI18n } from "@/lib/i18n-profile-intent";
import { setGuestPreview } from "@/lib/profile/guestPreviewStore";
import { VerifiedProfileBadge } from "@/components/profile/VerifiedProfileBadge";
import { ProfileViewsCard } from "@/components/network/ProfileViewsCard";
import { IntroductionsCard } from "@/components/network/IntroductionsCard";

import { promptDialog } from "@/lib/appDialogs";
import { CompanyPickerDialog } from "@/components/profile/CompanyPickerDialog";
import {
  ProfileContactRow as Card_ContactRow,
  ProfileSectionCard,
} from "@/components/profile/shell/ProfileShell";
import { BRAND_PILL_CLASS, BRAND_TILE_CLASS, brandTileStyle } from "@/components/common/brandTile";
import { useAnchorScroll } from "@/lib/network/useAnchorScroll";
type Gender = "male" | "female" | "neutral";
type TabKey = "about" | "experience" | "badges" | "activity" | "settings";
/** Rola w karcie „Wprowadzenia" - do mnie / wysłane / o mnie. */
type IntroBox = "bridge" | "requester" | "target";

const TAB_KEYS: readonly TabKey[] = [
  "about",
  "experience",
  "badges",
  "activity",
  "settings",
] as const;
const INTRO_BOXES: readonly IntroBox[] = ["bridge", "requester", "target"] as const;

interface ProfileIndexSearch {
  /** Zakładka otwierana z linku (powiadomienia, skróty w produkcie). */
  tab?: TabKey;
  /** Zakładka karty „Wprowadzenia" - `?intro=bridge` z powiadomienia o prośbie. */
  intro?: IntroBox;
}

// Powiadomienia sieciowe (wprowadzenia, wyświetlenia profilu, rezerwacje
// spotkań) linkują do KONKRETNEGO miejsca w tej trasie - `/profile?tab=activity
// &intro=bridge#i-<id>-pending`. Bez walidacji parametrów link prowadziłby na
// domyślną zakładkę „O mnie", a użytkownik szukałby ręcznie tego, o czym właśnie
// został powiadomiony. Nieznana wartość jest po cichu ignorowana (fail-soft):
// link ze starszej wersji produktu nie może wywrócić trasy profilu.
export const Route = createFileRoute("/profile/")({
  component: ProfileInline,
  validateSearch: (search: Record<string, unknown>): ProfileIndexSearch => {
    const rawTab = search["tab"];
    const rawIntro = search["intro"];
    const tab = TAB_KEYS.find((key) => key === rawTab);
    const intro = INTRO_BOXES.find((key) => key === rawIntro);
    return {
      ...(tab ? { tab } : {}),
      ...(intro ? { intro } : {}),
    };
  },
});

function ProfileInline() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  // `i18n-profile` wciąga też layout /profile, ale ekran awarii odczytu
  // (`profile.inline.loadFailed`) nie może zależeć od tego, kto akurat
  // zarejestrował słownik wcześniej.
  ensureProfileI18n();
  ensureProfileExtras2I18n();
  ensureProfileIntentI18n();
  const { t } = useTranslation();
  const { user, roles, session, isAdmin } = useAuth();
  const { data, loading, loadFailed, reload, saveField, upload, progress, status } =
    useProfileEditor();
  const { tab: tabFromUrl, intro: introFromUrl } = Route.useSearch();
  const [previewAsGuest, setPreviewAsGuest] = useState(false);
  const [tab, setTab] = useState<TabKey>(tabFromUrl ?? "about");

  // Kliknięcie w zakładkę zostaje stanem lokalnym (bez wpisów w historii), ale
  // NOWY link musi przestawić widok także wtedy, gdy komponent już żyje -
  // dwa powiadomienia o różne zakładki w tej samej sesji.
  useEffect(() => {
    if (tabFromUrl) setTab(tabFromUrl);
  }, [tabFromUrl]);

  // DRUGA POŁOWA KONTRAKTU DEEP-LINKU. Parametry `?tab` i `?intro` wyżej
  // doprowadzały na właściwą zakładkę i tam kończyły - fragment
  // `#i-<id>-<status>`, który producent powiadomień dokleja od 20260812101000,
  // nikt nie czytał i nikt nie przewijał. Wiersze mają teraz `id` w tym
  // formacie (src/lib/network/anchors.ts), a hook niżej dowozi ostatni krok.
  //
  // `tab` jako sygnał: właściwa lista renderuje się DOPIERO po przestawieniu
  // zakładki. Hook i tak ponawia próbę w oknie czasowym, bo wprowadzenia
  // dojeżdżają trzema zapytaniami - patrz jego nagłówek.
  useAnchorScroll(tab);
  const [companyPickerOpen, setCompanyPickerOpen] = useState(false);
  const companyTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Propaguj tryb podglądu gościa do layoutu /profile (ukrywa sidebar) i
  // sprzątaj przy odmontowaniu, żeby powrót na /profile/* nie zostawiał
  // fantomowego stanu "guest".
  useEffect(() => {
    setGuestPreview(previewAsGuest);
    return () => setGuestPreview(false);
  }, [previewAsGuest]);

  const fullName =
    [data.first_name, data.last_name].filter(Boolean).join(" ") ||
    data.display_name ||
    user?.email?.split("@")[0] ||
    t("profile.account.unnamed");

  const counts = useQuery({
    queryKey: ["profile-counts", user?.id],
    enabled: !!session && !!user,
    queryFn: async () => {
      const [bm, fa, fc, ft] = await Promise.all([
        supabase
          .from("user_bookmarks")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user!.id),
        supabase
          .from("user_follows")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user!.id)
          .eq("target_type", "author"),
        supabase
          .from("user_follows")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user!.id)
          .eq("target_type", "category"),
        supabase
          .from("user_follows")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user!.id)
          .eq("target_type", "tag"),
      ]);
      return {
        bookmarks: bm.count ?? 0,
        authors: fa.count ?? 0,
        categories: fc.count ?? 0,
        tags: ft.count ?? 0,
      };
    },
  });

  const isStaff = isAdmin;
  const editable = !previewAsGuest;

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  // TRZECI stan wiersza profilu: odczyt padł i nie ma potwierdzonych danych.
  // Pusty pulpit wyglądałby DOKŁADNIE jak konto świeżo założone („Dodaj
  // firmę", „Dodaj telefon"), a każde pole inline zapraszałoby do zapisu
  // nadpisującego prawdziwe dane - więc w tym stanie nie ma ani jednego
  // edytora, jest komunikat i ponowienie odczytu.
  if (loadFailed) {
    return (
      <div
        role="alert"
        className="mx-auto flex min-h-[40vh] w-full max-w-md flex-col items-center justify-center gap-3 text-center"
      >
        <p className="text-sm text-muted-foreground">{t("profile.inline.loadFailed")}</p>
        <Button type="button" variant="outline" size="sm" onClick={reload}>
          {t("profile.inline.retry")}
        </Button>
      </div>
    );
  }

  // "Ustawienia" to strefa prywatna - dane (płeć, miejsce zamieszkania) ustawia
  // wyłącznie właściciel na swoim profilu i nie są widoczne publicznie,
  // więc w podglądzie gościa zakładka w ogóle nie istnieje.
  const tabs: { key: TabKey; label: string }[] = [
    { key: "about", label: t("profile.tabs.about") },
    { key: "experience", label: t("profile.tabs.experience") },
    { key: "badges", label: t("profile.tabs.badges") },
    { key: "activity", label: t("profile.tabs.activity") },
    ...(editable ? [{ key: "settings" as const, label: t("profile.tabs.settings") }] : []),
  ];

  const activeTab: TabKey = tab === "settings" && !editable ? "about" : tab;

  return (
    <TooltipProvider>
      <div className="mx-auto w-full max-w-page-[72rem] space-y-4">
        {/* HERO */}
        <CenteredHero
          editable={editable}
          avatarUrl={data.avatar_url}
          coverUrl={data.cover_url}
          fullName={fullName}
          onUpload={upload}
          status={status}
          progress={progress}
          previewAsGuest={previewAsGuest}
          onTogglePreview={() => setPreviewAsGuest((v) => !v)}
          linkedinUrl={data.linkedin_url ?? null}
          twitterUrl={data.twitter_url ?? null}
        />

        <section className="rounded-[6px] border border-border bg-card px-5 sm:px-6 pt-16 sm:pt-20 pb-5">
          {/* Name */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-center sm:text-left">
            {editable ? (
              <InlineText
                value={data.display_name || fullName}
                onSave={(v) => saveField("display_name", v || null)}
                ariaLabel={t("profile.account.displayName")}
                placeholder={t("profile.account.displayName")}
                emptyLabel={t("profile.account.unnamed")}
                variant="title"
                maxLength={120}
                className="inline-block"
              />
            ) : (
              <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight leading-[1.1]">
                {fullName}
              </h1>
            )}
            {data.verified_at ? (
              <VerifiedProfileBadge withLabel={false} className="self-start mt-1.5" />
            ) : null}
          </div>

          {/* Company + Job */}
          <div className="mt-0.5 flex flex-wrap items-center justify-center sm:justify-start gap-x-1 gap-y-0.5 text-[13px] leading-[1.2]">
            {data.current_company ? (
              editable ? (
                <button
                  ref={companyTriggerRef}
                  type="button"
                  onClick={() => setCompanyPickerOpen(true)}
                  className="inline-flex max-w-full items-center gap-1.5 text-[13px] font-medium leading-[1.2] text-foreground align-middle transition-colors hover:text-primary"
                  aria-label={t("profile.account.currentCompany")}
                >
                  <CompanyLogoIcon className="h-11 w-20 shrink-0 self-center object-contain" />
                  <span className="min-w-0 leading-[1.2]">{data.current_company}</span>
                </button>
              ) : (
                <span className="inline-flex max-w-full items-center gap-1.5 text-[13px] font-medium leading-[1.2] text-foreground align-middle">
                  <CompanyLogoIcon className="h-11 w-20 shrink-0 self-center object-contain" />
                  <span className="min-w-0 leading-[1.2]">{data.current_company}</span>
                </span>
              )
            ) : editable ? (
              <button
                ref={companyTriggerRef}
                type="button"
                onClick={() => setCompanyPickerOpen(true)}
                className="inline-flex max-w-full items-center gap-1.5 text-[13px] font-medium leading-[1.2] text-muted-foreground italic align-middle transition-colors hover:text-foreground"
              >
                <CompanyLogoIcon className="h-11 w-20 shrink-0 self-center object-contain opacity-60" />
                <span className="min-w-0 leading-[1.2]">{t("profile.inline.addCompany")}</span>
              </button>
            ) : null}

            {data.job_title ? (
              <>
                <span className="inline-flex items-center text-[13px] leading-none text-muted-foreground/60">
                  •
                </span>
                {editable ? (
                  <InlineText
                    value={data.job_title}
                    onSave={(v) => saveField("job_title", v || null)}
                    ariaLabel={t("profile.account.jobTitle")}
                    placeholder={t("profile.account.jobTitle")}
                    emptyLabel={t("profile.inline.addJobTitle")}
                    variant="subtitle"
                    maxLength={120}
                    className="!inline-flex items-center !py-0 leading-[1.2]"
                    inputClassName="py-0 leading-[1.2]"
                  />
                ) : (
                  <span className="inline-flex items-center text-[13px] font-medium leading-[1.2] text-foreground">
                    {data.job_title}
                  </span>
                )}
              </>
            ) : editable ? (
              <InlineText
                value={data.job_title}
                onSave={(v) => saveField("job_title", v || null)}
                ariaLabel={t("profile.account.jobTitle")}
                placeholder={t("profile.account.jobTitle")}
                emptyLabel={t("profile.inline.addJobTitle")}
                variant="subtitle"
                maxLength={120}
                className="!inline-flex items-center !py-0 leading-[1.2]"
                inputClassName="py-0 leading-[1.2]"
              />
            ) : null}
          </div>

          {/* Meta pills: specialization, location, email */}
          <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
            {data.specialization ? (
              <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground">
                <Award className="h-3 w-3 text-primary" />
                {data.specialization}
              </span>
            ) : editable ? (
              <button
                type="button"
                onClick={() => {
                  void promptDialog({
                    title: t("profile.account.specialization"),
                    confirmLabel: t("common.save"),
                  }).then((v) => {
                    if (v != null) void saveField("specialization", v.trim() || null);
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-dashed border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground italic hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                <Award className="h-3 w-3" />
                {t("profile.inline.addSpecialization")}
              </button>
            ) : null}

            {data.location ? (
              <span
                style={brandTileStyle("location")}
                className={`inline-flex items-center gap-1.5 rounded-[6px] border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground ${BRAND_PILL_CLASS}`}
              >
                <MapPin className="h-3 w-3 text-primary" />
                {data.location}
              </span>
            ) : editable ? (
              <button
                type="button"
                onClick={() => {
                  void promptDialog({
                    title: t("profile.account.locationPh"),
                    confirmLabel: t("common.save"),
                  }).then((v) => {
                    if (v != null) void saveField("location", v.trim() || null);
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-dashed border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground italic hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                <MapPin className="h-3 w-3" />
                {t("profile.inline.addLocation")}
              </button>
            ) : null}

            {user?.email && (
              <a
                href={`mailto:${user.email}`}
                style={brandTileStyle("mail")}
                className={`inline-flex items-center gap-1.5 rounded-[6px] border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground ${BRAND_PILL_CLASS}`}
              >
                <Mail className="h-3 w-3 text-primary" />
                <span className="truncate max-w-[200px] sm:max-w-[280px]">{user.email}</span>
              </a>
            )}
          </div>

          {/* Guest preview action bar - odzwierciedla układ akcji z /author/$slug
              (Obserwuj / Dodaj do sieci / Wiadomość / Zgłoś). Widoczny wyłącznie
              w trybie „Podgląd jak gość". Akcje są celowo nieaktywne, bo nie
              można nawiązać relacji z własnym profilem - służą wizualizacji. */}
          {previewAsGuest && <GuestPreviewActionBar />}

          {!previewAsGuest && roles.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
              {roles.map((r) => (
                <span
                  key={r}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-primary/15 bg-primary/[0.08] px-2.5 py-[3px] text-[10px] font-semibold text-primary leading-none whitespace-nowrap"
                >
                  <ShieldCheck className="h-3 w-3" />
                  {t(`profile.role.${r}`)}
                </span>
              ))}
              {isStaff && (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="h-6 rounded-[6px] px-3 text-[10px] font-semibold gap-1 border-primary/20 hover:bg-primary/[0.05] hover:text-primary"
                >
                  <Link to="/admin" className="!text-foreground inline-flex items-center">
                    <ShieldCheck className="h-3 w-3" />
                    {t("profile.inline.adminPanel")}
                  </Link>
                </Button>
              )}
            </div>
          )}
        </section>

        {/* TABS NAV */}
        <nav className="relative rounded-[6px] border border-border bg-card">
          <div className="tabs-scroller flex items-center gap-0.5 px-2">
            {tabs.map((it) => {
              const active = activeTab === it.key;
              return (
                <button
                  key={it.key}
                  type="button"
                  onClick={() => setTab(it.key)}
                  className={cn(
                    "relative shrink-0 px-3 py-2.5 text-xs font-medium transition-colors",
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {it.label}
                  {active && (
                    <span
                      className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary"
                      aria-hidden
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* MAIN */}
        <div className="space-y-4 min-w-0">
          {activeTab === "about" && (
            <>
              <Card icon={<Activity className="h-3.5 w-3.5" />} title={t("profile.account.bio")}>
                {editable ? (
                  <InlineTextarea
                    value={data.bio}
                    onSave={(v) => saveField("bio", v || null)}
                    ariaLabel={t("profile.account.bio")}
                    placeholder={t("profile.inline.bioPlaceholder")}
                    emptyLabel={t("profile.inline.bioPlaceholder")}
                    maxLength={500}
                    rows={3}
                  />
                ) : (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/90">
                    {htmlToPlainText(data.bio) || "-"}
                  </p>
                )}
              </Card>

              <Card
                icon={<Mail className="h-3.5 w-3.5" />}
                title={t("profile.inline.contactSection")}
              >
                <ul className="divide-y divide-border/60">
                  {/* Email - read-only from auth */}
                  <ContactRow
                    icon={<BrandIcon name="mail" fallback={Mail} className="h-4 w-4" alt="" />}
                    brandKey="mail"
                    ariaLabel={t("profile.account.email")}
                  >
                    <a
                      href={`mailto:${user?.email ?? ""}`}
                      className="truncate text-sm text-foreground/90 hover:text-primary"
                    >
                      {user?.email}
                    </a>
                  </ContactRow>

                  {/* Phone */}
                  <ContactRow
                    icon={<BrandIcon name="phone" fallback={Phone} className="h-4 w-4" alt="" />}
                    brandKey="phone"
                    ariaLabel={t("profile.account.phone")}
                  >
                    {editable ? (
                      <InlineText
                        value={data.phone}
                        onSave={(v) => saveField("phone", v || null)}
                        ariaLabel={t("profile.account.phone")}
                        placeholder={t("profile.account.phonePh")}
                        emptyLabel={t("profile.inline.addPhone")}
                        maxLength={32}
                        className="w-full"
                      />
                    ) : data.phone ? (
                      <a
                        href={`tel:${data.phone}`}
                        className="truncate text-sm text-foreground/90 hover:text-primary"
                      >
                        {data.phone}
                      </a>
                    ) : (
                      <span className="text-sm italic text-muted-foreground/70">-</span>
                    )}
                  </ContactRow>

                  {/* Location */}
                  <ContactRow
                    icon={
                      <BrandIcon name="location" fallback={MapPin} className="h-4 w-4" alt="" />
                    }
                    brandKey="location"
                    ariaLabel={t("profile.account.location")}
                  >
                    {editable ? (
                      <InlineText
                        value={data.location}
                        onSave={(v) => saveField("location", v || null)}
                        ariaLabel={t("profile.account.location")}
                        placeholder={t("profile.account.locationPh")}
                        emptyLabel={t("profile.inline.addLocation")}
                        maxLength={160}
                        className="w-full"
                      />
                    ) : (
                      <span className="truncate text-sm text-foreground/90">
                        {data.location || "-"}
                      </span>
                    )}
                  </ContactRow>

                  {/* LinkedIn */}
                  <ContactRow
                    icon={
                      <BrandIcon
                        name="linkedin"
                        fallback={Linkedin}
                        className="h-4 w-4"
                        alt="LinkedIn"
                      />
                    }
                    brandKey="linkedin"
                    ariaLabel="LinkedIn"
                  >
                    {editable ? (
                      <InlineText
                        value={data.linkedin_url}
                        onSave={(v) => saveField("linkedin_url", v || null)}
                        ariaLabel="LinkedIn"
                        placeholder="https://linkedin.com/in/..."
                        emptyLabel={t("profile.inline.addLinkedin")}
                        maxLength={240}
                        className="w-full"
                      />
                    ) : data.linkedin_url ? (
                      <a
                        href={data.linkedin_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 truncate text-sm text-foreground/90 hover:text-primary"
                      >
                        {prettyUrl(data.linkedin_url)}
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                    ) : (
                      <span className="text-sm italic text-muted-foreground/70">-</span>
                    )}
                  </ContactRow>

                  {/* X */}
                  <ContactRow
                    icon={<BrandIcon name="x" fallback={XIcon} className="h-4 w-4" alt="X" />}
                    brandKey="x"
                    ariaLabel="X"
                  >
                    {editable ? (
                      <InlineText
                        value={data.twitter_url}
                        onSave={(v) => saveField("twitter_url", v || null)}
                        ariaLabel="X"
                        placeholder="https://x.com/..."
                        emptyLabel={t("profile.inline.addTwitter")}
                        maxLength={240}
                        className="w-full"
                      />
                    ) : data.twitter_url ? (
                      <a
                        href={data.twitter_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 truncate text-sm text-foreground/90 hover:text-primary"
                      >
                        {prettyUrl(data.twitter_url)}
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                    ) : (
                      <span className="text-sm italic text-muted-foreground/70">-</span>
                    )}
                  </ContactRow>
                </ul>
              </Card>

              {/* Warstwa INTENCJI + miernik kompletnosci. Stoi w zakladce "O mnie"
                  zaraz po bio i kontakcie, bo odpowiada na pytanie, ktore
                  katalog zadaje jako nastepne: nie kim jestes, a po co ktos ma
                  sie z Toba skontaktowac. */}
              {editable && <ProfileIntentSection editable={editable} />}

              {user?.id && data.tenant_id ? (
                <CvSection userId={user.id} tenantId={data.tenant_id} editable={editable} />
              ) : null}
            </>
          )}

          {activeTab === "experience" && user?.id && data.tenant_id && (
            <>
              <ExperienceSection userId={user.id} tenantId={data.tenant_id} editable={editable} />
              <EducationSection userId={user.id} tenantId={data.tenant_id} editable={editable} />
              <SkillsSection userId={user.id} tenantId={data.tenant_id} editable={editable} />
            </>
          )}

          {activeTab === "badges" && user?.id && data.tenant_id && (
            <>
              <AwardsSection
                userId={user.id}
                tenantId={data.tenant_id}
                editable={editable}
                kind="award"
              />
              <AwardsSection
                userId={user.id}
                tenantId={data.tenant_id}
                editable={editable}
                kind="recognition"
              />
              <AwardsSection
                userId={user.id}
                tenantId={data.tenant_id}
                editable={editable}
                kind="mention"
              />
            </>
          )}

          {activeTab === "activity" && (
            <>
              <Card
                icon={<Activity className="h-3.5 w-3.5" />}
                title={t("profile.inline.activitySection")}
              >
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat
                    icon={<Bookmark className="h-3.5 w-3.5" />}
                    value={counts.data?.bookmarks ?? 0}
                    label={t("profile.nav.bookmarks")}
                    to="/profile/bookmarks"
                  />
                  <Stat
                    icon={<Users className="h-3.5 w-3.5" />}
                    value={counts.data?.authors ?? 0}
                    label={t("profile.follows.tabAuthors")}
                    to="/profile/follows"
                  />
                  <Stat
                    icon={<Globe className="h-3.5 w-3.5" />}
                    value={counts.data?.categories ?? 0}
                    label={t("profile.follows.tabCategories")}
                    to="/profile/follows"
                  />
                  <Stat
                    icon={<Tag className="h-3.5 w-3.5" />}
                    value={counts.data?.tags ?? 0}
                    label={t("profile.follows.tabTags")}
                    to="/profile/follows"
                  />
                </div>
              </Card>
              {/* Kotwice `profile-views` / `introductions`: cel linków z
                  powiadomień `profile_view` i `introduction`. */}
              <Card
                id="profile-views"
                icon={<Eye className="h-3.5 w-3.5" />}
                title={t("network.profileViews.title")}
              >
                <ProfileViewsCard />
              </Card>
              <Card
                id="introductions"
                icon={<Users className="h-3.5 w-3.5" />}
                title={t("network.introductions.title")}
              >
                <IntroductionsCard {...(introFromUrl ? { initialRole: introFromUrl } : {})} />
              </Card>

              <Card icon={<Globe className="h-3.5 w-3.5" />} title={t("profile.inline.shortcuts")}>
                <div className="grid gap-1">
                  <SecondaryLink to="/profile/membership" icon={<Crown className="h-3.5 w-3.5" />}>
                    {t("profile.nav.membership")}
                  </SecondaryLink>
                  <SecondaryLink to="/profile/interests" icon={<Heart className="h-3.5 w-3.5" />}>
                    {t("profile.nav.interests")}
                  </SecondaryLink>
                  <SecondaryLink
                    to="/profile/social"
                    icon={<ExternalLink className="h-3.5 w-3.5" />}
                  >
                    {t("profile.nav.social")}
                  </SecondaryLink>
                  <SecondaryLink to="/profile/billing" icon={<Receipt className="h-3.5 w-3.5" />}>
                    {t("profile.nav.billing")}
                  </SecondaryLink>
                  <SecondaryLink
                    to="/profile/subscription"
                    icon={<ShieldCheck className="h-3.5 w-3.5" />}
                  >
                    {t("profile.nav.subscription")}
                  </SecondaryLink>
                  <SecondaryLink
                    to="/profile/security"
                    icon={<ShieldCheck className="h-3.5 w-3.5" />}
                  >
                    {t("profile.nav.security")}
                  </SecondaryLink>
                </div>
              </Card>
            </>
          )}

          {activeTab === "settings" && editable && (
            <Card icon={<ShieldCheck className="h-3.5 w-3.5" />} title={t("profile.tabs.settings")}>
              <dl className="grid gap-2 text-sm">
                <Row label={t("profile.account.gender")}>
                  {editable ? (
                    <Select
                      value={data.gender ?? "auto"}
                      onValueChange={(v) =>
                        saveField("gender", v === "auto" ? null : (v as Gender))
                      }
                    >
                      <SelectTrigger className="h-7 w-full max-w-[240px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">{t("profile.account.genderAuto")}</SelectItem>
                        <SelectItem value="female">{t("profile.account.genderFemale")}</SelectItem>
                        <SelectItem value="male">{t("profile.account.genderMale")}</SelectItem>
                        <SelectItem value="neutral">
                          {t("profile.account.genderNeutral")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <span>
                      {data.gender ? t(`profile.account.gender${cap(data.gender)}`) : "-"}
                    </span>
                  )}
                </Row>
                <Row label={t("profile.account.location")}>
                  {editable ? (
                    <InlineText
                      value={data.location}
                      onSave={(v) => saveField("location", v || null)}
                      ariaLabel={t("profile.account.location")}
                      placeholder={t("profile.account.locationPh")}
                      emptyLabel={t("profile.inline.notSet")}
                      maxLength={160}
                    />
                  ) : (
                    <span>{data.location || "-"}</span>
                  )}
                </Row>
              </dl>
            </Card>
          )}
        </div>
      </div>
      <CompanyPickerDialog
        open={companyPickerOpen}
        onOpenChange={setCompanyPickerOpen}
        currentCompanyId={data.current_company_id}
        currentCompanyName={data.current_company}
        returnFocusRef={companyTriggerRef}
      />
    </TooltipProvider>
  );
}

/* ----------------------------- Hero ---------------------------------- */

type UploadKind = "avatar" | "cover";
type Status = "idle" | "uploading" | "success" | "failed";

function CenteredHero({
  editable,
  avatarUrl,
  coverUrl,
  fullName,
  onUpload,
  status,
  progress,
  previewAsGuest,
  onTogglePreview,
  linkedinUrl,
  twitterUrl,
}: {
  editable: boolean;
  avatarUrl: string | null;
  coverUrl: string | null;
  fullName: string;
  onUpload: (file: File, kind: UploadKind) => Promise<void>;
  status: Record<UploadKind, Status>;
  progress: Record<UploadKind, number>;
  previewAsGuest: boolean;
  onTogglePreview: () => void;
  linkedinUrl: string | null;
  twitterUrl: string | null;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith("pl") ? "pl" : "en";

  const avatarInput = useRef<HTMLInputElement | null>(null);
  const coverInput = useRef<HTMLInputElement | null>(null);
  const [hoverCover, setHoverCover] = useState(false);
  const [hoverAvatar, setHoverAvatar] = useState(false);
  const upCover = status.cover === "uploading";
  const upAvatar = status.avatar === "uploading";

  return (
    <section className="relative">
      {/* Cover */}
      <div
        className="relative h-40 sm:h-52 md:h-60 w-full overflow-hidden rounded-[6px] bg-gradient-to-br from-muted via-muted/60 to-primary/10"
        onMouseEnter={() => setHoverCover(true)}
        onMouseLeave={() => setHoverCover(false)}
      >
        {coverUrl ? (
          <img src={coverUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
            <div className="inline-flex items-center">
              <ImageIcon className="mr-1.5 h-4 w-4" aria-hidden />
              {t("profile.account.coverPlaceholder")}
            </div>
            <span className="text-[10px] text-muted-foreground/70">
              {lang === "pl"
                ? "Zalecane: 1600 × 400 px (4:1), JPG/PNG, do 5 MB"
                : "Recommended: 1600 × 400 px (4:1), JPG/PNG, up to 5 MB"}
            </span>
          </div>
        )}

        {/* Action bar top-right */}
        <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1.5">
          {editable && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => coverInput.current?.click()}
              disabled={upCover}
              className={cn(
                "backdrop-blur-md bg-background/70 hover:bg-background/90 transition-opacity",
                hoverCover || upCover ? "opacity-100" : "opacity-80",
              )}
            >
              {upCover ? <Loader2 className="animate-spin" /> : <Camera />}
              {upCover ? t("profile.account.uploading") : t("profile.account.uploadCover")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={previewAsGuest ? "default" : "secondary"}
            onClick={onTogglePreview}
          >
            {previewAsGuest ? <Pencil /> : <Eye />}
            {previewAsGuest ? t("profile.inline.editMode") : t("profile.inline.viewAsGuest")}
          </Button>
        </div>

        {upCover && (
          <div className="absolute inset-x-2.5 bottom-2.5 z-10">
            <Progress value={progress.cover} className="h-1" />
          </div>
        )}
      </div>

      {/* Avatar - centered, overlapping */}
      <div
        className="absolute left-1/2 -translate-x-1/2 -bottom-10 sm:-bottom-12 z-20"
        onMouseEnter={() => setHoverAvatar(true)}
        onMouseLeave={() => setHoverAvatar(false)}
      >
        {/* Gradient halo ring */}
        <div className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-[10px] bg-gradient-to-br from-primary/60 via-primary/20 to-transparent p-[3px] shadow-[0_10px_30px_-10px_color-mix(in oklab, var(--primary) 45%, transparent)]">
          <div className="relative h-full w-full rounded-[7px] ring-[3px] ring-background bg-background overflow-hidden">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-full w-full rounded-[7px] object-cover"
              />
            ) : (
              <button
                type="button"
                onClick={() => editable && avatarInput.current?.click()}
                disabled={!editable || upAvatar}
                className="group flex h-full w-full flex-col items-center justify-center gap-1 rounded-[7px] bg-gradient-to-br from-muted to-muted/40 text-muted-foreground transition-colors hover:from-primary/15 hover:to-primary/5 hover:text-primary"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-background/80 ring-1 ring-border shadow-sm group-hover:ring-primary/40">
                  {upAvatar ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                </span>
                {editable && (
                  <>
                    <span className="text-[10px] font-medium tracking-wide uppercase">
                      {t("profile.inline.addAvatar")}
                    </span>
                    <span className="text-[9px] leading-tight text-muted-foreground/70 normal-case tracking-normal">
                      {t("profile.inline.avatarSize")}
                    </span>
                  </>
                )}
              </button>
            )}

            {editable && avatarUrl && (
              <button
                type="button"
                onClick={() => avatarInput.current?.click()}
                disabled={upAvatar}
                className={cn(
                  "absolute inset-0 inline-flex flex-col items-center justify-center gap-1 rounded-[7px] bg-black/55 text-white backdrop-blur-[2px] transition-opacity",
                  hoverAvatar || upAvatar ? "opacity-100" : "opacity-0",
                )}
              >
                {upAvatar ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
                <span className="text-[10px] font-medium tracking-wide uppercase">
                  {t("profile.inline.changeAvatar")}
                </span>
              </button>
            )}
          </div>

          {/* Social mini-icons bottom-right */}
          {(linkedinUrl || twitterUrl) && (
            <div className="absolute -bottom-1.5 -right-1.5 flex items-center gap-1 z-10 bg-white dark:bg-background rounded-[6px]">
              {linkedinUrl && (
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn"
                  style={brandTileStyle("linkedin")}
                  className={`${BRAND_TILE_CLASS} h-6 w-6 bg-background ring-2 ring-background shadow-sm`}
                >
                  <BrandIcon
                    name="linkedin"
                    fallback={Linkedin}
                    className="h-3.5 w-3.5"
                    alt="LinkedIn"
                  />
                </a>
              )}
              {twitterUrl && (
                <a
                  href={twitterUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="X"
                  style={brandTileStyle("x")}
                  className={`${BRAND_TILE_CLASS} h-6 w-6 bg-background ring-2 ring-background shadow-sm`}
                >
                  <BrandIcon name="x" fallback={XIcon} className="h-3.5 w-3.5" alt="X" />
                </a>
              )}
            </div>
          )}

          {upAvatar && (
            <div className="absolute -bottom-2 left-1 right-1 z-10">
              <Progress value={progress.avatar} className="h-1" />
            </div>
          )}
        </div>
      </div>

      {/* Hidden file inputs */}
      <input
        ref={coverInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onUpload(f, "cover");
          e.target.value = "";
        }}
      />
      <input
        ref={avatarInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onUpload(f, "avatar");
          e.target.value = "";
        }}
      />
    </section>
  );
}

/* --------------------------- UI atoms -------------------------------- */

// Karta sekcji i wiersz kontaktu są WSPÓLNE z profilem uczestnika wydarzenia
// (event builder / preview) - jedno źródło wyglądu, zero rozjazdu wizualnego.
const Card = ProfileSectionCard;

function CompanyLogoIcon({ className = "h-3 w-3" }: { className?: string }) {
  // Logo firmy zaciągane z Admin Panel -> Wygląd -> Theme Options (klucz "theme_options.logo").
  // Wybiera wariant zgodny z aktualnym motywem (light/dark); fallback: ikona Briefcase.
  const cfg = useSiteSetting<{ logo?: { main?: string; main_dark?: string } }>("theme_options", {
    logo: {},
  });
  const { theme } = useTheme();
  const l = cfg.logo ?? {};
  const src = theme === "dark" ? l.main_dark || l.main : l.main || l.main_dark;
  if (!src) return <Briefcase className={cn("object-contain", className)} />;
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className={cn("mx-auto object-contain", className)}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-center gap-2">
      <dt className="text-[10px] uppercase tracking-wide leading-normal text-muted-foreground">
        {label}
      </dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function Stat({
  icon,
  value,
  label,
  to,
}: {
  icon: ReactNode;
  value: number;
  label: string;
  to: string;
}) {
  return (
    <Link
      to={to}
      className="group flex flex-col items-start gap-0.5 rounded-[6px] border border-border bg-background p-2.5 transition-colors hover:border-primary/40 hover:bg-primary/5"
    >
      <span className="text-muted-foreground group-hover:text-primary">{icon}</span>
      <span className="text-base font-semibold leading-none">{value}</span>
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>
    </Link>
  );
}

function SecondaryLink({
  to,
  icon,
  children,
}: {
  to: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between rounded-[6px] px-2.5 py-1.5 text-xs text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
    >
      <span className="flex items-center gap-2">
        <span className="text-muted-foreground">{icon}</span>
        {children}
      </span>
      <ExternalLink className="h-3 w-3 text-muted-foreground" />
    </Link>
  );
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const ContactRow = Card_ContactRow;

function prettyUrl(url: string): string {
  try {
    const u = new URL(url);
    return (u.host + u.pathname).replace(/\/$/, "").replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Wizualizacja paska akcji „jak widzi Cię gość" - lustro układu z /author/$slug.
// Wszystkie CTA są nieaktywne (nie można nawiązać relacji sam ze sobą); tooltip
// wyjaśnia, że to podgląd. Klucze i18n są współdzielone z siecią kontaktów
// (`network.*`) plus fallback defaultValue dla PL/EN.
function GuestPreviewActionBar() {
  const { t } = useTranslation();
  const previewHint = t("network.guestPreview.hint");
  const pillBase =
    "group/pill relative inline-flex items-center gap-1.5 rounded-[6px] border px-3 h-7 text-[11px] font-medium transition-all duration-200 ease-out cursor-not-allowed select-none overflow-hidden " +
    "disabled:opacity-100 " +
    "hover:-translate-y-px hover:shadow-[0_4px_14px_-6px_rgba(0,0,0,0.18)] " +
    "[&_svg]:transition-transform [&_svg]:duration-200 hover:[&_svg]:scale-110";
  const shine =
    "before:pointer-events-none before:absolute before:inset-0 before:-translate-x-full before:bg-gradient-to-r before:from-transparent before:via-white/25 before:to-transparent before:transition-transform before:duration-700 group-hover/pill:before:translate-x-full";
  return (
    <div
      className="mt-3 flex flex-wrap items-center justify-center gap-1.5 rounded-[6px] border border-dashed border-border/60 bg-muted/20 px-2 py-1.5 backdrop-blur-sm sm:justify-start"
      role="group"
      aria-label={previewHint}
      title={previewHint}
    >
      <span className="inline-flex items-center gap-1 rounded-[6px] bg-foreground/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Eye className="h-2.5 w-2.5" aria-hidden />
        {t("network.guestPreview.badge")}
      </span>
      <button
        type="button"
        disabled
        aria-disabled
        title={previewHint}
        className={`${pillBase} ${shine} border-border/70 bg-background/60 text-foreground/80`}
      >
        <BellPlus className="h-3.5 w-3.5" aria-hidden />
        {t("network.guestPreview.follow")}
      </button>
      <button
        type="button"
        disabled
        aria-disabled
        title={previewHint}
        className={`${pillBase} ${shine} border-transparent bg-primary/90 text-primary-foreground hover:bg-primary`}
      >
        <UserPlus className="h-3.5 w-3.5 text-white" aria-hidden />
        {t("network.connect")}
      </button>
      <button
        type="button"
        disabled
        aria-disabled
        title={previewHint}
        className={`${pillBase} ${shine} border-border/70 bg-secondary/70 text-secondary-foreground`}
      >
        <MessageCircle className="h-3.5 w-3.5" aria-hidden />
        {t("network.messageAction")}
      </button>
      <button
        type="button"
        disabled
        aria-disabled
        title={previewHint}
        className={`${pillBase} border-transparent bg-transparent text-muted-foreground hover:text-foreground`}
      >
        <Flag className="h-3.5 w-3.5" aria-hidden />
        {t("network.report")}
      </button>
    </div>
  );
}
