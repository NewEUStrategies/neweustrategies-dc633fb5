// Admin "Contact Center": list, filter, manage incoming contact-form messages
// and edit per-tenant contact-form settings (recipient, auto-reply, etc.).
import { confirmDialog } from "@/lib/appDialogs";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowLeft, Check, Mail, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminFilterChips } from "@/components/admin/molecules/AdminFilterChips";
import { AdminFormSwitchRow } from "@/components/admin/molecules/AdminFormSwitchRow";
import { AdminFormTextRow } from "@/components/admin/molecules/AdminFormTextRow";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { adminPageHead } from "@/lib/adminPageHead";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/contact")({
  head: () =>
    adminPageHead(
      "Centrum kontaktu",
      "Wiadomości z formularza kontaktowego oraz ustawienia powiadomień i auto-odpowiedzi.",
    ),
  component: AdminContactPage,
});

type ContactMessage = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  subject: string | null;
  message: string;
  lang: string;
  status: string;
  created_at: string;
  read_at: string | null;
  archived_at: string | null;
  newsletter_opt_in: boolean | null;
  recipient: string | null;
  source: string | null;
  confirmation_sent_at: string | null;
};

type Settings = {
  tenant_id: string;
  default_recipient: string | null;
  auto_reply_enabled: boolean;
  auto_reply_subject_pl: string;
  auto_reply_subject_en: string;
  auto_reply_body_pl: string;
  auto_reply_body_en: string;
  notify_admin_enabled: boolean;
  notify_admin_subject_pl: string;
  notify_admin_subject_en: string;
  from_address: string | null;
  from_name: string | null;
  newsletter_double_optin: boolean;
};

function AdminContactPage() {
  const { i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const L = lang === "pl" ? PL : EN;
  return (
    <>
      <AdminPageHeader title={L.title} description={L.subtitle} />
      <Tabs defaultValue="inbox">
        <TabsList className="mb-4">
          <TabsTrigger value="inbox">{L.tab.inbox}</TabsTrigger>
          <TabsTrigger value="settings">{L.tab.settings}</TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-0">
          <Inboxes L={L} />
        </TabsContent>
        <TabsContent value="settings" className="mt-0">
          <SettingsTab L={L} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Inboxes({ L }: { L: typeof PL }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread" | "archived">("unread");
  const [q, setQ] = useState("");
  // Cała wiadomość, nie samo id: otwarcie oznacza ją jako przeczytaną, więc
  // w filtrze „Nieprzeczytane" wiersz znika z listy przy pierwszym odświeżeniu
  // i karta zamykała się operatorowi w trakcie czytania.
  const [opened, setOpened] = useState<ContactMessage | null>(null);

  const {
    data: rows = [],
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["admin-contact-messages", filter],
    queryFn: async () => {
      let qb = supabase
        .from("contact_messages")
        .select(
          "id,name,email,phone,company,subject,message,lang,status,created_at,read_at,archived_at,newsletter_opt_in,recipient,source,confirmation_sent_at",
        )
        .order("created_at", { ascending: false })
        .limit(500);
      if (filter === "unread") qb = qb.is("read_at", null).is("archived_at", null);
      else if (filter === "archived") qb = qb.not("archived_at", "is", null);
      const { data, error } = await qb;
      if (error) throw error;
      return (data ?? []) as ContactMessage[];
    },
  });

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) =>
      [r.name, r.email, r.subject ?? "", r.message, r.company ?? ""].some((v) =>
        v.toLowerCase().includes(needle),
      ),
    );
  }, [rows, q]);

  const current = rows.find((r) => r.id === opened?.id) ?? opened;

  const mark = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<ContactMessage> }) => {
      const { error } = await supabase
        .from("contact_messages")
        .update(patch as never)
        .eq("id", id);
      if (error) throw error;
    },
    onError: (error: Error) => toast.error(error.message),
    onSuccess: (_data, { id, patch }) => {
      setOpened((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
      qc.invalidateQueries({ queryKey: ["admin-contact-messages"] });
    },
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("contact_messages").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setOpened(null);
      qc.invalidateQueries({ queryKey: ["admin-contact-messages"] });
      toast.success(L.deleted);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  useEffect(() => {
    if (current && !current.read_at) {
      mark.mutate({ id: current.id, patch: { read_at: new Date().toISOString(), status: "read" } });
    }
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Telefon: albo lista, albo wiadomość - ułożone jedno pod drugim chowałyby
  // treść pod całą listą.
  return (
    <div className="grid gap-3 md:grid-cols-[320px_minmax(0,1fr)]">
      <aside
        className={cn(
          "flex-col overflow-hidden rounded-md border border-border bg-card md:flex",
          current ? "hidden" : "flex",
        )}
      >
        <div className="flex items-center gap-1 border-b border-border p-2">
          <AdminFilterChips
            label={L.filterLabel}
            options={(["unread", "all", "archived"] as const).map((id) => ({
              id,
              label: L.filter[id],
            }))}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setOpened(null);
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            onClick={() => void refetch()}
            aria-label={L.refresh}
            title={L.refresh}
          >
            <RefreshCw className={isFetching ? "animate-spin" : undefined} />
          </Button>
        </div>
        <div className="border-b border-border p-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={L.search}
            aria-label={L.search}
            className="text-xs"
          />
        </div>
        <ul className="m-0 max-h-[70vh] flex-1 list-none divide-y divide-border overflow-y-auto p-0">
          {isLoading && <li className="p-3 text-xs text-muted-foreground">{L.loading}</li>}
          {isError && (
            <li>
              <AdminLoadError
                className="p-3 text-xs"
                message={L.loadError}
                retrying={isFetching}
                onRetry={() => void refetch()}
              />
            </li>
          )}
          {!isLoading && !isError && filtered.length === 0 && (
            <li className="p-3 text-xs text-muted-foreground">
              {q.trim() && rows.length > 0 ? L.noMatches : L.empty}
            </li>
          )}
          {filtered.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setOpened(m)}
                aria-current={current?.id === m.id ? "true" : undefined}
                className={cn(
                  "w-full px-3 py-2 text-left hover:bg-muted/60",
                  current?.id === m.id && "bg-muted",
                )}
              >
                <span className="flex items-center gap-2">
                  {" "}
                  {!m.read_at && (
                    <span
                      role="img"
                      aria-label={L.unreadDot}
                      className="size-1.5 shrink-0 rounded-full bg-brand"
                    />
                  )}{" "}
                  <span className="flex-1 truncate text-xs font-medium">
                    {" "}
                    {m.subject || m.name || m.email}{" "}
                  </span>{" "}
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {new Date(m.created_at).toLocaleDateString()}
                  </span>
                </span>{" "}
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {" "}
                  {[m.name, m.email].filter(Boolean).join(" · ")}{" "}
                </span>{" "}
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {m.message}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section
        className={cn(
          "min-w-0 rounded-md border border-border bg-card p-4 md:min-h-[60vh]",
          !current && "hidden md:block",
        )}
      >
        {!current ? (
          <p className="m-0 text-sm text-muted-foreground">{L.pickOne}</p>
        ) : (
          <div className="space-y-4">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 md:hidden"
              onClick={() => setOpened(null)}
            >
              <ArrowLeft />
              {L.back}
            </Button>
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="m-0 break-words text-base font-semibold">
                  {current.subject || L.noSubject}
                </h2>
                <p className="m-0 mt-0.5 break-words text-xs text-muted-foreground">
                  {current.name} &lt;{current.email}&gt;
                  {current.company ? ` · ${current.company}` : ""}
                  {current.phone ? ` · ${current.phone}` : ""}
                  {" · "}
                  {new Date(current.created_at).toLocaleString()}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <Badge variant="outline" className="text-[11px] font-medium">
                    {current.lang.toUpperCase()}
                  </Badge>
                  {current.status === "done" && (
                    <Badge variant="secondary" className="text-[11px] font-medium">
                      {L.closed}
                    </Badge>
                  )}
                  {current.newsletter_opt_in && (
                    <Badge variant="secondary" className="text-[11px] font-medium">
                      Newsletter
                    </Badge>
                  )}
                  {current.confirmation_sent_at && (
                    <Badge variant="secondary" className="text-[11px] font-medium">
                      {L.confirmed}
                    </Badge>
                  )}
                  {current.source && (
                    <Badge
                      variant="outline"
                      className="text-[11px] font-medium"
                      title={L.sourceLabel}
                    >
                      {current.source}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={`mailto:${current.email}?subject=Re: ${encodeURIComponent(current.subject ?? "")}`}
                  >
                    <Mail />
                    {L.reply}
                  </a>
                </Button>
                {current.status !== "done" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={mark.isPending}
                    onClick={() =>
                      mark.mutate(
                        { id: current.id, patch: { status: "done" } },
                        { onSuccess: () => toast.success(L.closedToast) },
                      )
                    }
                  >
                    <Check />
                    {L.done}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={mark.isPending}
                  onClick={() =>
                    mark.mutate(
                      {
                        id: current.id,
                        patch: {
                          archived_at: current.archived_at ? null : new Date().toISOString(),
                        },
                      },
                      {
                        onSuccess: () =>
                          toast.success(current.archived_at ? L.restoredToast : L.archivedToast),
                      },
                    )
                  }
                >
                  {current.archived_at ? <ArchiveRestore /> : <Archive />}
                  {current.archived_at ? L.unarchive : L.archive}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="hover:text-destructive"
                  aria-label={L.remove}
                  title={L.remove}
                  disabled={del.isPending}
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: L.confirmDelete,
                        destructive: true,
                        confirmLabel: L.remove,
                      })
                    )
                      del.mutate(current.id);
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            </header>
            <p className="m-0 max-w-prose whitespace-pre-wrap break-words text-sm">
              {current.message}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

function SettingsTab({ L }: { L: typeof PL }) {
  const qc = useQueryClient();
  const {
    data: settings,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["contact-form-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contact_form_settings")
        .select("*")
        .maybeSingle();
      if (error) throw error;
      return data as Settings | null;
    },
  });
  const [form, setForm] = useState<Partial<Settings>>({});
  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const save = useMutation({
    mutationFn: async () => {
      const {
        data: { user },
      } = await supabase.auth
        .getSession()
        .then((r) => ({ data: { user: r.data.session?.user ?? null } }));
      if (!user) throw new Error(L.noSession);
      const { data: profile } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("id", user.id)
        .maybeSingle();
      if (!profile?.tenant_id) throw new Error(L.noTenant);
      const payload = { ...form, tenant_id: profile.tenant_id };
      const { error } = await supabase
        .from("contact_form_settings")
        .upsert(payload, { onConflict: "tenant_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contact-form-settings"] });
      toast.success(L.saved);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <p className="m-0 text-sm text-muted-foreground">{L.settingsLoading}</p>;
  // Pusty formularz po nieudanym odczycie nadpisałby zapisane ustawienia.
  if (isError)
    return (
      <AdminLoadError
        className="rounded-lg border border-border bg-card p-4 text-sm"
        message={L.settingsError}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  const f = form;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    setForm((s) => ({ ...s, [k]: v }));

  return (
    <form
      className="max-w-4xl space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <SettingsCard title={L.section.delivery}>
        <div className="grid gap-3 sm:grid-cols-2">
          <AdminFormTextRow
            className="sm:col-span-2"
            label={L.field.recipient}
            value={f.default_recipient ?? ""}
            onValueChange={(value) => set("default_recipient", value)}
          />
          <AdminFormTextRow
            label={L.field.fromName}
            value={f.from_name ?? ""}
            onValueChange={(value) => set("from_name", value)}
          />
          <AdminFormTextRow
            label={L.field.fromAddress}
            value={f.from_address ?? ""}
            onValueChange={(value) => set("from_address", value)}
          />
        </div>
        <AdminFormSwitchRow
          label={L.field.notifyAdmin}
          checked={!!f.notify_admin_enabled}
          onCheckedChange={(v) => set("notify_admin_enabled", v)}
        />
        <p className="m-0 text-xs text-muted-foreground">{L.help.email}</p>
      </SettingsCard>

      <SettingsCard title={L.section.autoReply}>
        <AdminFormSwitchRow
          label={L.field.autoReplyEnabled}
          checked={!!f.auto_reply_enabled}
          onCheckedChange={(v) => set("auto_reply_enabled", v)}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <AdminFormTextRow
            label={L.field.subjectPL}
            value={f.auto_reply_subject_pl ?? ""}
            onValueChange={(value) => set("auto_reply_subject_pl", value)}
          />
          <AdminFormTextRow
            label={L.field.subjectEN}
            value={f.auto_reply_subject_en ?? ""}
            onValueChange={(value) => set("auto_reply_subject_en", value)}
          />
          <AdminFormTextRow
            label={L.field.bodyPL}
            rows={5}
            value={f.auto_reply_body_pl ?? ""}
            onValueChange={(value) => set("auto_reply_body_pl", value)}
          />
          <AdminFormTextRow
            label={L.field.bodyEN}
            rows={5}
            value={f.auto_reply_body_en ?? ""}
            onValueChange={(value) => set("auto_reply_body_en", value)}
          />
        </div>
      </SettingsCard>

      <SettingsCard title={L.section.newsletter}>
        <AdminFormSwitchRow
          label={L.field.doubleOptin}
          hint={L.help.newsletter}
          checked={!!f.newsletter_double_optin}
          onCheckedChange={(v) => set("newsletter_double_optin", v)}
        />
      </SettingsCard>

      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? L.saving : L.save}
        </Button>
      </div>
    </form>
  );
}

function SettingsCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-md border border-border bg-card p-4">
      <h2 className="m-0 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const PL = {
  title: "Centrum kontaktu",
  subtitle: "Wiadomości z formularza kontaktowego i ustawienia odpowiedzi.",
  tab: { inbox: "Wiadomości", settings: "Ustawienia" },
  filter: { unread: "Nieprzeczytane", all: "Wszystkie", archived: "Archiwum" },
  filterLabel: "Status wiadomości",
  refresh: "Odśwież",
  search: "Szukaj: nadawca, temat, treść…",
  loading: "Ładowanie wiadomości…",
  loadError: "Nie udało się wczytać wiadomości.",
  empty: "Brak wiadomości.",
  noMatches: "Nic nie pasuje do wyszukiwania.",
  unreadDot: "Nieprzeczytana",
  back: "Wróć do listy",
  pickOne: "Wybierz wiadomość z listy.",
  noSubject: "(brak tematu)",
  reply: "Odpowiedz",
  archive: "Archiwizuj",
  unarchive: "Przywróć",
  done: "Oznacz jako załatwioną",
  closed: "Załatwiona",
  closedToast: "Oznaczono jako załatwioną.",
  archivedToast: "Zarchiwizowano.",
  restoredToast: "Przywrócono.",
  remove: "Usuń wiadomość",
  sourceLabel: "Źródło wiadomości",
  confirmDelete: "Usunąć tę wiadomość?",
  deleted: "Wiadomość usunięta.",
  confirmed: "Potwierdzenie wysłane",
  settingsLoading: "Ładowanie ustawień…",
  settingsError: "Nie udało się wczytać ustawień.",
  noSession: "Sesja wygasła. Zaloguj się ponownie.",
  noTenant: "Nie ustalono organizacji Twojego konta. Odśwież stronę i spróbuj ponownie.",
  save: "Zapisz ustawienia",
  saving: "Zapisywanie…",
  saved: "Zapisano.",
  section: { delivery: "Dostarczanie", autoReply: "Auto-odpowiedź", newsletter: "Newsletter" },
  field: {
    recipient: "Domyślny e-mail odbiorcy",
    fromName: "Nazwa nadawcy",
    fromAddress: "Adres nadawcy (zweryfikowany)",
    notifyAdmin: "Powiadamiaj administratora o nowej wiadomości",
    autoReplyEnabled: "Wysyłaj auto-odpowiedź do nadawcy",
    subjectPL: "Temat (PL)",
    subjectEN: "Temat (EN)",
    bodyPL: "Treść (PL)",
    bodyEN: "Treść (EN)",
    doubleOptin: "Wymagaj potwierdzenia zapisu (double opt-in)",
  },
  help: {
    email:
      "Wysyłka e-maili wymaga skonfigurowanego dostawcy poczty. Bez niego wiadomości są zapisywane, ale e-maile nie są wysyłane.",
    newsletter:
      "Po wysłaniu wiadomości użytkownik otrzyma osobny e-mail z linkiem potwierdzającym zapis do newslettera.",
  },
};
const EN = {
  title: "Contact center",
  subtitle: "Contact form messages and reply settings.",
  tab: { inbox: "Messages", settings: "Settings" },
  filter: { unread: "Unread", all: "All", archived: "Archived" },
  filterLabel: "Message status",
  refresh: "Refresh",
  search: "Search: sender, subject, content…",
  loading: "Loading messages…",
  loadError: "Could not load the messages.",
  empty: "No messages.",
  noMatches: "Nothing matches your search.",
  unreadDot: "Unread",
  back: "Back to the list",
  pickOne: "Pick a message from the list.",
  noSubject: "(no subject)",
  reply: "Reply",
  archive: "Archive",
  unarchive: "Restore",
  done: "Mark as handled",
  closed: "Handled",
  closedToast: "Marked as handled.",
  archivedToast: "Archived.",
  restoredToast: "Restored.",
  remove: "Delete message",
  sourceLabel: "Message source",
  confirmDelete: "Delete this message?",
  deleted: "Message deleted.",
  confirmed: "Confirmation sent",
  settingsLoading: "Loading settings…",
  settingsError: "Could not load the settings.",
  noSession: "Your session has expired. Sign in again.",
  noTenant: "Your account has no organization resolved. Reload the page and try again.",
  save: "Save settings",
  saving: "Saving…",
  saved: "Saved.",
  section: { delivery: "Delivery", autoReply: "Auto-reply", newsletter: "Newsletter" },
  field: {
    recipient: "Default recipient email",
    fromName: "Sender name",
    fromAddress: "Sender address (verified)",
    notifyAdmin: "Notify admin of new messages",
    autoReplyEnabled: "Send auto-reply to sender",
    subjectPL: "Subject (PL)",
    subjectEN: "Subject (EN)",
    bodyPL: "Body (PL)",
    bodyEN: "Body (EN)",
    doubleOptin: "Require subscription confirmation (double opt-in)",
  },
  help: {
    email:
      "Email delivery requires a configured mail provider. Without it, messages are stored but no emails are sent.",
    newsletter:
      "After submitting, the user gets a separate email with a link to confirm their newsletter subscription.",
  },
};
