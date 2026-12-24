// /admin/newsletter/campaigns/$id — edytor kampanii + wysyłka.
//
// ROLE (S1 def. 10). Edycję i wysyłkę kampanii prowadzi administrator albo
// redaktor - serwer zamyka je bramką roli, RLS kampanii wpuszcza tylko te
// role. Autor widzi przyciski zapisu i wysyłki jako wyłączone Z POWODEM,
// zamiast akcji, którą baza i tak odrzuci.
//
// KAMPANIA KUPONOWA (P04, R-25). Kampania podpięta pod kampanię kuponową
// (`getCampaign().coupon`) pokazuje panel z segmentem, liczbą odbiorców
// i wolnych kodów; wysyłka czeka na policzenie odbiorców i jest zablokowana,
// gdy kodów jest mniej niż odbiorców. Kody błędów trybu kuponowego
// (`COUPON_CODES_INSUFFICIENT:<n>:<m>`, `COUPON_SEGMENT_INVALID`) idą do
// operatora zdaniem, nie surowym kodem.
import { useState, useEffect, useRef } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useTranslation } from "react-i18next";
import { uiLang } from "@/lib/i18n/format";
import { ensureI18n as ensureNewsletterAdminI18n } from "@/lib/i18n-newsletter-admin";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Save, Send, Mail, Users } from "lucide-react";
import {
  getCampaign,
  getCampaignEngagement,
  upsertCampaign,
  countCampaignAudience,
  sendCampaignTest,
  sendCampaign,
  readAudienceFilter,
  type AudienceFilter,
  type CampaignRow,
} from "@/lib/newsletter-campaigns.functions";
import { Button } from "@/components/ui/button";

import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { FloatingInput } from "@/components/ui/floating-input";
import { Textarea } from "@/components/ui/textarea";
import { CampaignContentBuilder } from "@/components/admin/newsletter/CampaignContentBuilder";
import { campaignErrorText } from "@/components/admin/newsletter/campaignErrors";
import { CampaignEngagementCard } from "@/components/admin/newsletter/molecules/CampaignEngagementCard";
import { couponSendErrorMessage } from "@/components/admin/coupons/couponSendErrors";
import { couponSendBlock } from "@/components/admin/coupons/couponSendBlock";
import { NewsletterCouponPanel } from "@/components/admin/coupons/organisms/NewsletterCouponPanel";
import { DisabledReason } from "@/components/admin/pricing/atoms/DisabledReason";
import { useAuth } from "@/hooks/useAuth";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n as ensureAdminCouponsI18n } from "@/lib/i18n-admin-coupons";
import { parseEmailDoc, createDefaultEmailDoc, type EmailDoc } from "@/lib/newsletter/emailDoc";
import { newsletterKeys } from "@/lib/newsletter/keys";
import { campaignMeasurementQueryOptions } from "@/lib/privacy/measurementQueries";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMembershipTiers, tierName } from "@/lib/billing/tiers";
import { compareTierRank } from "@/lib/billing/tierRanks";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/admin/newsletter/campaigns/$id")({
  head: () =>
    adminPageHead(
      "Kampania newslettera",
      "Treść, odbiorcy i harmonogram kampanii newslettera, wysyłka testowa i wysyłka do listy.",
    ),
  component: CampaignEditor,
});

interface FormState {
  name: string;
  subject_pl: string;
  subject_en: string;
  html_pl: string;
  html_en: string;
  /** Silnik treści: "doc" = kreator bloków, "html" = surowy HTML (legacy). */
  editor: "html" | "doc";
  content_doc: EmailDoc;
  from_name: string;
  from_email: string;
  reply_to: string;
  audience_filter: AudienceFilter;
  /** Wartość <input type=datetime-local> (czas lokalny); "" = bez planu. */
  scheduled_at_local: string;
}

/** Kampania w wysyłce albo wysłana - treści i odbiorców nie da się już zmienić. */
function isCampaignLocked(status: string): boolean {
  return status === "sending" || status === "sent";
}

/** ISO (UTC) -> wartość datetime-local w strefie przeglądarki. */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Stan formularza z wiersza kampanii. */
function formFromCampaign(campaign: CampaignRow): FormState {
  return {
    name: campaign.name,
    subject_pl: campaign.subject_pl,
    subject_en: campaign.subject_en,
    html_pl: campaign.html_pl,
    html_en: campaign.html_en,
    editor: campaign.editor === "doc" ? "doc" : "html",
    content_doc: parseEmailDoc(campaign.content_doc) ?? createDefaultEmailDoc(),
    from_name: campaign.from_name ?? "",
    from_email: campaign.from_email ?? "",
    reply_to: campaign.reply_to ?? "",
    audience_filter: readAudienceFilter(campaign.audience_filter),
    scheduled_at_local: isoToLocalInput(campaign.scheduled_at),
  };
}

/** Wartość datetime-local -> ISO (UTC); pusta/niepoprawna -> null. */
function localInputToIso(v: string): string | null {
  if (!v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function CampaignEditor() {
  const { id } = Route.useParams();
  ensureNewsletterAdminI18n();
  // Panel kampanii kuponowej, powód blokady i komunikaty trybu kuponowego.
  ensureAdminCouponsI18n();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { roles } = useAuth();
  // def. 10: zapis i wysyłka - administrator albo redaktor (serwer i RLS
  // odrzucą resztę; panel nie proponuje akcji skazanej na odmowę).
  const canManage = roles.includes("admin") || roles.includes("editor");
  const roleReason = canManage ? null : t("adminCoupons.newsletterCampaign.roleRequired");

  const get = useServerFn(getCampaign);
  const save = useServerFn(upsertCampaign);
  const count = useServerFn(countCampaignAudience);
  const test = useServerFn(sendCampaignTest);
  const send = useServerFn(sendCampaign);
  const engagement = useServerFn(getCampaignEngagement);

  const { data: campaign, isLoading } = useQuery({
    queryKey: newsletterKeys.campaign(id),
    queryFn: () => get({ data: { id } }),
  });

  const [form, setForm] = useState<FormState | null>(null);
  // Ostatnia wersja zapisana na serwerze - porównanie po referencji, bo każda
  // edycja formularza tworzy nowy obiekt.
  const savedForm = useRef<FormState | null>(null);
  const [testEmail, setTestEmail] = useState("");
  const [testLang, setTestLang] = useState<"pl" | "en">("pl");
  const [previewLang, setPreviewLang] = useState<"pl" | "en">("pl");
  // Powody, dla których bramka reputacji zatrzymała wysyłkę (kody z serwera:
  // "reputation_blocked:complaint_rate,hard_bounce_rate"). Niepusta lista
  // otwiera dialog świadomego potwierdzenia ryzyka.
  const [gateReasons, setGateReasons] = useState<string[]>([]);
  const tiersQ = useMembershipTiers();

  useEffect(() => {
    if (campaign && !form) {
      const loaded = formFromCampaign(campaign);
      savedForm.current = loaded;
      setForm(loaded);
    }
  }, [campaign, form]);

  const {
    data: audience,
    isFetching: audienceCounting,
    isError: audienceFailed,
    refetch: recountAudience,
  } = useQuery({
    queryKey: newsletterKeys.campaignAudience(id, form?.audience_filter),
    queryFn: () => count({ data: form?.audience_filter ?? {} }),
    enabled: Boolean(form),
  });

  const { data: engagementStats } = useQuery({
    queryKey: newsletterKeys.campaignEngagement(id),
    queryFn: () => engagement({ data: { id } }),
  });

  // I9d-Y2: mianownik wskaźników = odbiorcy MIERZENI (zgoda na pomiar
  // w chwili wysyłki). Odczyt wpuszcza admina i redaktora (bramka serwera) -
  // innym rolom panel go nie wysyła, a kafelek zostaje przy wysłanych.
  const { data: measurementRead } = useQuery({
    ...campaignMeasurementQueryOptions(id),
    enabled: canManage,
  });
  const measurement = measurementRead?.state === "ready" ? measurementRead.data : null;

  const persist = async (state: FormState) => {
    const result = await save({
      data: {
        id,
        name: state.name,
        subject_pl: state.subject_pl,
        subject_en: state.subject_en,
        html_pl: state.html_pl,
        html_en: state.html_en,
        editor: state.editor,
        // Zawsze utrwalamy oba silniki (wzorzec posts: blocks_data +
        // builder_data współistnieją); `editor` decyduje, który jest
        // autorytatywny przy wysyłce. Dzięki temu przełączenie doc↔html
        // i zapis NIE kasuje pracy w drugim silniku.
        content_doc: state.content_doc,
        from_name: state.from_name || null,
        from_email: state.from_email || null,
        reply_to: state.reply_to || null,
        audience_filter: state.audience_filter,
        scheduled_at: localInputToIso(state.scheduled_at_local),
      },
    });
    savedForm.current = state;
    return result;
  };

  /**
   * Zapis poprzedzający wysyłkę albo test: serwer czyta kampanię z BAZY, więc
   * bez niego wyszłaby poprzednia wersja, a nie ta z ekranu. Błąd zapisu leci
   * dalej i zatrzymuje wysyłkę. Termin, który już minął, nie jest zapisywany:
   * automat uznałby kampanię za zaległą i wysłał ją do całej listy, choć
   * operator kliknął tylko test.
   */
  const persistBeforeSend = async (state: FormState) => {
    const scheduled = localInputToIso(state.scheduled_at_local);
    const overdue = scheduled !== null && new Date(scheduled).getTime() <= Date.now();
    const next = overdue ? { ...state, scheduled_at_local: "" } : state;
    await persist(next);
    if (overdue) setForm((current) => current && { ...current, scheduled_at_local: "" });
    void qc.invalidateQueries({ queryKey: newsletterKeys.campaignsAll() });
  };

  const saveMut = useMutation({
    mutationFn: persist,
    onSuccess: () => {
      toast.success(t("adminNewsletter.campaigns.detailSaved"));
      qc.invalidateQueries({ queryKey: newsletterKeys.campaignsAll() });
    },
    onError: (err: Error) => toast.error(campaignErrorText(err.message, t)),
  });

  const testMut = useMutation({
    mutationFn: async () => {
      const editable = campaign && !isCampaignLocked(campaign.status);
      if (form && editable && form !== savedForm.current) await persistBeforeSend(form);
      return test({ data: { id, toEmail: testEmail, language: testLang } });
    },
    onSuccess: () => toast.success(t("adminNewsletter.campaigns.testSent")),
    onError: (err: Error) =>
      toast.error(
        err.message.includes("test_recipient_not_allowed")
          ? t("adminNewsletter.campaigns.testRecipientNotAllowed")
          : campaignErrorText(err.message, t),
      ),
  });

  const sendMut = useMutation({
    // Wysyłka idzie porcjami (MAX_EMAILS_PER_INVOCATION na request) - pętla
    // kontynuuje aż done, odświeżając licznik między porcjami. Zamknięcie
    // karty NIE przerywa kampanii trwale: tick crona / ponowne wejście
    // podejmie ją dzięki oddanej dzierżawie.
    mutationFn: async (acknowledgeReputation: boolean) => {
      // Wznowienie (`sending`) idzie na zapisanej wersji - tej, którą część
      // listy już dostała.
      if (form && campaign && !isCampaignLocked(campaign.status)) await persistBeforeSend(form);
      let res = await send({ data: { id, acknowledgeReputation } });
      let guard = 0;
      while (!res.done && guard < 500) {
        guard++;
        qc.invalidateQueries({ queryKey: newsletterKeys.campaignsAll() });
        // Kolejne porcje idą bez potwierdzenia: kampania jest już `sending`,
        // więc bramka reputacji jej nie dotyczy (patrz sendCampaign).
        res = await send({ data: { id, acknowledgeReputation: false } });
      }
      return res;
    },
    onSuccess: (res) => {
      setGateReasons([]);
      toast.success(
        t("adminNewsletter.campaigns.testResult", { sent: res.sent, failed: res.failed }),
      );
      qc.invalidateQueries({ queryKey: newsletterKeys.campaignsAll() });
    },
    onError: (err: Error) => {
      // Bramka reputacji zwraca kod z powodami - zamiast surowego toasta
      // pokazujemy dialog, w którym operator może świadomie potwierdzić ryzyko.
      const blocked = err.message.match(/^reputation_blocked:?(.*)$/);
      if (blocked) {
        setGateReasons(blocked[1] ? blocked[1].split(",").filter(Boolean) : []);
        return;
      }
      // Tryb kuponowy zatrzymał wysyłkę (za mało kodów, zły segment) - zdanie
      // zamiast kodu, a kafel kodów i licznik odbiorców odświeżamy, bo to one
      // mówią, co poprawić.
      const couponMessage = couponSendErrorMessage(err.message, t);
      if (couponMessage) {
        toast.error(couponMessage);
        qc.invalidateQueries({ queryKey: newsletterKeys.campaign(id) });
        return;
      }
      toast.error(campaignErrorText(err.message, t));
      qc.invalidateQueries({ queryKey: newsletterKeys.campaign(id) });
    },
  });

  if (isLoading || !form) {
    return (
      <div className="p-6 text-muted-foreground">
        {t("adminNewsletter.campaigns.detailLoading")}
      </div>
    );
  }
  if (!campaign) {
    return (
      <div className="p-6 text-muted-foreground">{t("adminNewsletter.campaigns.notFound")}</div>
    );
  }

  const readonly = isCampaignLocked(campaign.status);
  // Do ilu osób wyjdzie TA wysyłka: przy wznowieniu po błędzie bez tych, które
  // już dostały maila. `null` = jeszcze nie wiadomo (nigdy „0 na zapas").
  const recipientsToSend =
    audience && !audienceCounting && !audienceFailed
      ? Math.max(0, audience.count - campaign.sent_count)
      : null;
  const canResume = campaign.status === "sending" && !sendMut.isPending;
  // R-25: kampania kuponowa wychodzi dopiero, gdy wiadomo, do ilu osób, i gdy
  // kodów starczy dla wszystkich.
  const couponBlock = couponSendBlock({
    coupon: campaign.coupon ?? null,
    recipients: audience?.count,
    sentCount: campaign.sent_count,
  });
  const sendReason =
    roleReason ??
    (couponBlock === "short"
      ? t("adminCoupons.newsletterCampaign.codesShort", {
          available: campaign.coupon?.codesAvailable ?? 0,
          recipients: audience?.count ?? 0,
        })
      : couponBlock === "counting"
        ? t("adminCoupons.newsletterCampaign.counting")
        : null);

  const toggleLang = (lang: "pl" | "en", on: boolean) => {
    const current = form.audience_filter.languages ?? [];
    const next = on ? [...new Set([...current, lang])] : current.filter((l) => l !== lang);
    setForm({
      ...form,
      audience_filter: { ...form.audience_filter, languages: next.length ? next : undefined },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate({ to: "/admin/newsletter/campaigns" })}
            aria-label={t("adminNewsletter.campaigns.back")}
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="m-0 font-display">
              {form.name || t("adminNewsletter.campaigns.detailEyebrow")}
            </h1>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="outline">{campaign.status}</Badge>
              {campaign.sent_count > 0 && (
                <span>
                  {t("adminNewsletter.campaigns.sentLabel")}: {campaign.sent_count} /{" "}
                  {campaign.recipient_count}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DisabledReason reason={roleReason}>
            <Button
              variant="outline"
              onClick={() => saveMut.mutate(form)}
              disabled={!canManage || saveMut.isPending || sendMut.isPending || readonly}
            >
              <Save className="w-4 h-4 mr-2" />
              {t("adminNewsletter.campaigns.saveChanges")}
            </Button>
          </DisabledReason>
          {canResume && (
            <DisabledReason reason={roleReason}>
              <Button variant="outline" onClick={() => sendMut.mutate(false)} disabled={!canManage}>
                <Send className="w-4 h-4 mr-2" />
                {t("adminNewsletter.campaigns.resume")}
              </Button>
            </DisabledReason>
          )}
          <AlertDialog>
            <DisabledReason reason={readonly ? null : sendReason}>
              <AlertDialogTrigger asChild>
                <Button
                  disabled={readonly || sendMut.isPending || sendReason !== null}
                  onClick={() => void recountAudience()}
                >
                  <Send className="w-4 h-4 mr-2" />
                  {t("adminNewsletter.campaigns.sendNow")}
                </Button>
              </AlertDialogTrigger>
            </DisabledReason>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t("adminNewsletter.campaigns.sendConfirmHeading")}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {recipientsToSend !== null
                    ? t("adminNewsletter.campaigns.sendConfirmCount", { count: recipientsToSend })
                    : audienceFailed && !audienceCounting
                      ? t("adminNewsletter.campaigns.sendConfirmCountError")
                      : t("adminNewsletter.campaigns.sendConfirmCounting")}{" "}
                  {t("adminNewsletter.campaigns.sendConfirmSaves")}
                  {campaign.coupon && (
                    <>
                      {" "}
                      {t("adminCoupons.newsletterCampaign.confirmCodes", {
                        available: campaign.coupon.codesAvailable,
                      })}
                    </>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("adminNewsletter.campaigns.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  disabled={recipientsToSend === null}
                  onClick={() => sendMut.mutate(false)}
                >
                  {t("adminNewsletter.campaigns.send")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {/* Bramka reputacji: wysyłka wstrzymana, dopóki operator nie
              potwierdzi ryzyka. Osobny dialog (nie toast), bo to decyzja
              o konsekwencjach dla całej domeny nadawczej. */}
          <AlertDialog
            open={gateReasons.length > 0}
            onOpenChange={(open) => !open && setGateReasons([])}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-destructive">
                  <AlertTriangle className="w-4 h-4" />
                  {t("adminNewsletter.campaigns.sendingPaused")}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t("adminNewsletter.campaigns.riskIntro")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <ul className="list-disc pl-5 text-sm text-destructive/90 space-y-1">
                {gateReasons.map((code) => (
                  <li key={code}>
                    {code === "complaint_rate"
                      ? t("adminNewsletter.campaigns.riskComplaints")
                      : t("adminNewsletter.campaigns.riskBounces")}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {t("adminNewsletter.campaigns.riskWhereToLook")}
              </p>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("adminNewsletter.campaigns.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => sendMut.mutate(true)}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {t("adminNewsletter.campaigns.sendDespiteRisk")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("adminNewsletter.campaigns.settingsHeading")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <FloatingInput
                label={t("adminNewsletter.campaigns.internalName")}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={readonly}
              />
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 max-w-[280px]">
                    <Label htmlFor="campaign-schedule-send" className="mb-1 block text-xs">
                      {t("adminNewsletter.campaigns.scheduleSend")}
                    </Label>
                    <DateInput
                      id="campaign-schedule-send"
                      type="datetime-local"
                      value={form.scheduled_at_local}
                      onChange={(e) => setForm({ ...form, scheduled_at_local: e.target.value })}
                      disabled={readonly}
                    />
                  </div>
                  {form.scheduled_at_local && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={readonly}
                      onClick={() => setForm({ ...form, scheduled_at_local: "" })}
                    >
                      {t("adminNewsletter.campaigns.clearSchedule")}
                    </Button>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("adminNewsletter.campaigns.scheduleHint")}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <FloatingInput
                  label={t("adminNewsletter.campaigns.fromName")}
                  value={form.from_name}
                  onChange={(e) => setForm({ ...form, from_name: e.target.value })}
                  disabled={readonly}
                />
                <FloatingInput
                  label={t("adminNewsletter.campaigns.fromEmail")}
                  type="email"
                  value={form.from_email}
                  onChange={(e) => setForm({ ...form, from_email: e.target.value })}
                  disabled={readonly}
                />
              </div>
              <FloatingInput
                label="Reply-To"
                type="email"
                value={form.reply_to}
                onChange={(e) => setForm({ ...form, reply_to: e.target.value })}
                disabled={readonly}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">
                <Mail className="w-4 h-4 inline mr-2" />
                {t("adminNewsletter.campaigns.contentHeading")}
              </CardTitle>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={form.editor === "doc" ? "default" : "outline"}
                  className="h-7 text-[11px]"
                  disabled={readonly}
                  onClick={() => setForm({ ...form, editor: "doc" })}
                >
                  {t("adminNewsletter.campaigns.builderTab")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={form.editor === "html" ? "default" : "outline"}
                  className="h-7 text-[11px]"
                  disabled={readonly}
                  onClick={() => setForm({ ...form, editor: "html" })}
                >
                  HTML
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Temat jest wspólny dla obu silników. */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <FloatingInput
                  label={t("adminNewsletter.campaigns.subjectPl")}
                  value={form.subject_pl}
                  onChange={(e) => setForm({ ...form, subject_pl: e.target.value })}
                  disabled={readonly}
                />
                <FloatingInput
                  label={t("adminNewsletter.campaigns.subjectEn")}
                  value={form.subject_en}
                  onChange={(e) => setForm({ ...form, subject_en: e.target.value })}
                  disabled={readonly}
                />
              </div>

              {form.editor === "doc" ? (
                <CampaignContentBuilder
                  doc={form.content_doc}
                  onChange={(content_doc) => setForm({ ...form, content_doc })}
                  previewLang={previewLang}
                  onPreviewLangChange={setPreviewLang}
                />
              ) : (
                <Tabs defaultValue="pl">
                  <TabsList>
                    <TabsTrigger value="pl">Polski</TabsTrigger>
                    <TabsTrigger value="en">English</TabsTrigger>
                  </TabsList>
                  <TabsContent value="pl" className="space-y-3">
                    <div>
                      <Label>HTML (PL)</Label>
                      <Textarea
                        aria-label="HTML (PL)"
                        value={form.html_pl}
                        onChange={(e) => setForm({ ...form, html_pl: e.target.value })}
                        disabled={readonly}
                        rows={14}
                        className="font-mono text-xs"
                        placeholder="<h1>Witaj {{firstName}}</h1><p>…</p>"
                      />
                    </div>
                  </TabsContent>
                  <TabsContent value="en" className="space-y-3">
                    <div>
                      <Label>HTML (EN)</Label>
                      <Textarea
                        aria-label="HTML (EN)"
                        value={form.html_en}
                        onChange={(e) => setForm({ ...form, html_en: e.target.value })}
                        disabled={readonly}
                        rows={14}
                        className="font-mono text-xs"
                        placeholder="<h1>Hi {{firstName}}</h1><p>…</p>"
                      />
                    </div>
                  </TabsContent>
                </Tabs>
              )}
              <p className="text-xs text-muted-foreground mt-2">
                {t("adminNewsletter.campaigns.variablesHint", {
                  interpolation: { skipOnVariables: true },
                })}
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {campaign.coupon && (
            <NewsletterCouponPanel
              coupon={campaign.coupon}
              segment={form.audience_filter.segment}
              recipients={audience?.count}
              sentCount={campaign.sent_count}
            />
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <Users className="w-4 h-4 inline mr-2" />
                {t("adminNewsletter.campaigns.audience")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label className="text-xs uppercase text-muted-foreground">
                  {t("adminNewsletter.campaigns.languagesLabel")}
                </Label>
                <div className="flex items-center gap-4 mt-2">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.audience_filter.languages?.includes("pl") ?? false}
                      onCheckedChange={(v) => toggleLang("pl", Boolean(v))}
                      disabled={readonly}
                    />
                    Polski
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.audience_filter.languages?.includes("en") ?? false}
                      onCheckedChange={(v) => toggleLang("en", Boolean(v))}
                      disabled={readonly}
                    />
                    English
                  </label>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("adminNewsletter.campaigns.emptyMeansAll")}
                </p>
              </div>
              <FloatingInput
                label={t("adminNewsletter.campaigns.sourceOptional")}
                value={form.audience_filter.source ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    audience_filter: {
                      ...form.audience_filter,
                      source: e.target.value || undefined,
                    },
                  })
                }
                disabled={readonly}
              />

              <div>
                <Label className="text-xs uppercase text-muted-foreground">
                  {t("adminNewsletter.campaigns.membershipLevel")}
                </Label>
                <Select
                  value={String(form.audience_filter.min_tier_rank ?? 0)}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      audience_filter: {
                        ...form.audience_filter,
                        min_tier_rank: Number(v) > 0 ? Number(v) : undefined,
                      },
                    })
                  }
                  disabled={readonly}
                >
                  <SelectTrigger aria-label={t("adminNewsletter.campaigns.membershipLevel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">
                      {t("adminNewsletter.campaigns.allSubscribers")}
                    </SelectItem>
                    {[...(tiersQ.data ?? [])]
                      .filter((tier) => tier.rank > 0)
                      .sort(compareTierRank)
                      .map((tier) => (
                        <SelectItem key={tier.key} value={String(tier.rank)}>
                          {t("adminNewsletter.campaigns.tierFrom")}{" "}
                          {tierName(tier, uiLang(i18n.language))}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("adminNewsletter.campaigns.membershipHint")}
                </p>
              </div>
              <div className="pt-2 border-t border-border">
                <div className="text-2xl font-semibold tabular-nums">{audience?.count ?? "—"}</div>
                <div className="text-xs text-muted-foreground">
                  {t("adminNewsletter.campaigns.matchingSubscribers")}
                </div>
              </div>
            </CardContent>
          </Card>

          <CampaignEngagementCard
            engagement={engagementStats}
            delivered={campaign.sent_count || 0}
            measurement={measurement}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("adminNewsletter.campaigns.testSendHeading")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <FloatingInput
                label={t("adminNewsletter.campaigns.testEmail")}
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
              />

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant={testLang === "pl" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTestLang("pl")}
                >
                  PL
                </Button>
                <Button
                  type="button"
                  variant={testLang === "en" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTestLang("en")}
                >
                  EN
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="ml-auto"
                  disabled={!testEmail || testMut.isPending}
                  onClick={() => testMut.mutate()}
                >
                  <Send className="w-3.5 h-3.5 mr-1" />
                  {t("adminNewsletter.campaigns.sendTest")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
