// Modal do zbiorczego importu zespołu z widgetów team-member na wskazanej stronie.
// Preview + wybór osób + tryb wysyłki + opcjonalne linkowanie widgetów po imporcie.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-team-media";
// Błędy osób z importu tłumaczy `invitationErrorKey` (klucze dynamiczne),
// więc nakładka `adminUsers` jest importowana wprost.
import "@/lib/i18n-admin-users";
import { adminActionErrorText } from "@/lib/admin/adminActionErrors";
import { invitationErrorKey } from "@/lib/admin/invitationErrors";
import { useServerFn } from "@tanstack/react-start";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  previewTeamImport,
  createInvitations,
  sendInvitationsBulk,
  linkTeamWidgets,
  provisionTeamMembers,
  type TeamImportCandidate,
} from "@/lib/admin/invitations.functions";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pageSlug?: string;
  onDone?: () => void;
}

export function TeamImportDialog({ open, onOpenChange, pageSlug = "o-nas", onDone }: Props) {
  const { t } = useTranslation();
  const [candidates, setCandidates] = useState<TeamImportCandidate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<"magic_link" | "temp_password">("magic_link");
  const [role, setRole] = useState<"admin" | "editor" | "author" | "user">("author");
  const [autoLink, setAutoLink] = useState(true);
  const [sendNow, setSendNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  // Odmowa albo awaria podglądu stoi w miejscu listy: pusta tabela wyglądałaby
  // jak „nie ma kogo importować".
  const [previewError, setPreviewError] = useState<unknown>(null);

  const preview = useServerFn(previewTeamImport);
  const create = useServerFn(createInvitations);
  const bulkSend = useServerFn(sendInvitationsBulk);
  const link = useServerFn(linkTeamWidgets);
  const provision = useServerFn(provisionTeamMembers);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setPreviewError(null);
    preview({ data: { pageSlug } })
      .then((r) => {
        setCandidates(r.candidates);
        // domyślnie zaznacz tych, którzy jeszcze nie mają konta ani zaproszenia
        setSelected(
          new Set(
            r.candidates
              .filter((c) => !c.existingUserId && !c.existingInvitationId)
              .map((c) => c.email),
          ),
        );
      })
      .catch((e: unknown) => setPreviewError(e ?? new Error()))
      .finally(() => setLoading(false));
  }, [open, pageSlug, preview]);

  const toggle = (email: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(email)) n.delete(email);
      else n.add(email);
      return n;
    });
  };

  const run = async () => {
    setBusy(true);
    try {
      const items = candidates
        .filter((c) => selected.has(c.email) && !c.existingUserId)
        .map((c) => ({
          email: c.email,
          display_name: c.name,
          role,
          mode,
          source: `team_import:${pageSlug}`,
          metadata: {
            widgetId: c.widgetId,
            position_pl: c.position_pl,
            position_en: c.position_en,
            programLabel_pl: c.programLabel_pl,
            programLabel_en: c.programLabel_en,
            photo: c.photo,
            phone: c.phone,
            bio_pl: c.bio_pl,
            bio_en: c.bio_en,
            linkedin: c.linkedin,
            facebook: c.facebook,
            instagram: c.instagram,
            website: c.website,
          },
        }));

      if (items.length === 0) {
        toast.info(t("adminTeamMedia.teamImport.toastNoNew"));
        return;
      }

      const r = await create({ data: { items } });
      toast.success(t("adminTeamMedia.teamImport.toastCreated", { count: r.created }));

      if (sendNow && r.ids.length > 0) {
        const s = await bulkSend({ data: { ids: r.ids } });
        const ok = s.results.filter((x) => x.ok).length;
        const fail = s.results.length - ok;
        toast.success(t("adminTeamMedia.teamImport.toastSent", { ok, fail }));
      }

      if (autoLink) {
        const l = await link({ data: { pageSlug } });
        toast.success(
          t("adminTeamMedia.teamImport.toastLinked", { count: l.updated, slug: pageSlug }),
        );
      }

      onDone?.();
      onOpenChange(false);
    } catch (e) {
      toast.error(adminActionErrorText(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{t("adminTeamMedia.teamImport.title", { slug: pageSlug })}</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4 py-2">
          <div>
            <Label>{t("adminTeamMedia.teamImport.roleAll")}</Label>
            <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
              <SelectTrigger aria-label={t("adminTeamMedia.teamImport.roleAll")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="author">Author</SelectItem>
                <SelectItem value="editor">Editor</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="user">User</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("adminTeamMedia.teamImport.sendMode")}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
              <SelectTrigger aria-label={t("adminTeamMedia.teamImport.sendMode")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="magic_link">
                  {t("adminTeamMedia.teamImport.modeMagic")}
                </SelectItem>
                <SelectItem value="temp_password">
                  {t("adminTeamMedia.teamImport.modeTempPassword")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox checked={autoLink} onCheckedChange={(v) => setAutoLink(v === true)} />
            {t("adminTeamMedia.teamImport.linkAfter")}
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={sendNow} onCheckedChange={(v) => setSendNow(v === true)} />
            {t("adminTeamMedia.teamImport.sendNow")}
          </label>
        </div>

        <div className="flex-1 overflow-auto border border-border rounded mt-2">
          {loading ? (
            <div className="p-6 text-sm text-muted-foreground">
              {t("adminTeamMedia.teamImport.loading")}
            </div>
          ) : previewError !== null ? (
            <p role="alert" className="m-0 p-6 text-sm text-destructive">
              {adminActionErrorText(previewError, t)}
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/30 text-xs uppercase">
                <tr>
                  <th className="p-2 w-8"></th>
                  <th className="p-2 text-left">{t("adminTeamMedia.teamImport.colName")}</th>
                  <th className="p-2 text-left">{t("adminTeamMedia.teamImport.colEmail")}</th>
                  <th className="p-2 text-left">{t("adminTeamMedia.teamImport.colFunction")}</th>
                  <th className="p-2 text-left">{t("adminTeamMedia.teamImport.colStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => {
                  const exists = !!c.existingUserId;
                  return (
                    <tr key={c.email} className="border-t border-border">
                      <td className="p-2">
                        <Checkbox
                          checked={selected.has(c.email)}
                          disabled={exists}
                          onCheckedChange={() => toggle(c.email)}
                        />
                      </td>
                      <td className="p-2">{c.name}</td>
                      <td className="p-2 text-muted-foreground">{c.email}</td>
                      <td className="p-2 text-xs">
                        {c.programLabel_pl ?? c.position_pl ?? c.position_en ?? "-"}
                      </td>
                      <td className="p-2 text-xs">
                        {exists ? (
                          <span className="text-emerald-600">
                            {t("adminTeamMedia.teamImport.statusExists")}
                          </span>
                        ) : c.existingInvitationId ? (
                          <span className="text-brand-ink">
                            {t("adminTeamMedia.teamImport.statusQueued")}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            {t("adminTeamMedia.teamImport.statusNew")}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          <div className="flex-1 text-xs text-muted-foreground">
            {t("adminTeamMedia.teamImport.selectedCount", {
              selected: selected.size,
              total: candidates.length,
            })}
          </div>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="outline"
            disabled={busy || candidates.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await provision({ data: { pageSlug, role, autoLink } });
                toast.success(
                  t("adminTeamMedia.teamImport.toastProvisioned", {
                    created: r.created,
                    skipped: r.skipped,
                    linked: r.linked,
                  }),
                );
                if (r.errors.length > 0) {
                  toast.error(
                    t("adminTeamMedia.teamImport.toastErrors", {
                      count: r.errors.length,
                      email: r.errors[0].email,
                      error: t(invitationErrorKey(r.errors[0].error)),
                    }),
                  );
                }
                onDone?.();
                onOpenChange(false);
              } catch (e) {
                toast.error(adminActionErrorText(e, t));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "..." : t("adminTeamMedia.teamImport.provisionBtn")}
          </Button>
          <Button onClick={run} disabled={busy || selected.size === 0}>
            {busy ? "..." : t("adminTeamMedia.teamImport.createInvitesBtn")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
