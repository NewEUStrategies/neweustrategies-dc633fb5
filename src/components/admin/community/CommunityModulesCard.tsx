// Dostępność modułów społeczności i ustawienia czatu (site_settings.community_modules).
// Zmiany czytają na żywo: useCommunityModules (przełączniki) i baza przy
// tworzeniu rozmowy oraz wysyłaniu pliku (czas znikania, przechowywanie plików).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { SettingToggle } from "@/components/admin/atoms/SettingToggle";
import { AdminFormEnumRow } from "@/components/admin/molecules/AdminFormEnumRow";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  fetchCommunityModules,
  updateCommunityModules,
  type CommunityModulesSettings,
} from "@/lib/admin/community";
import {
  ATTACHMENT_RETENTION_OPTIONS,
  attachmentRetentionDays,
} from "@/lib/chat/attachmentRetention";

type ModuleKey = {
  [K in keyof CommunityModulesSettings]: CommunityModulesSettings[K] extends boolean ? K : never;
}[keyof CommunityModulesSettings];

const MODULES: readonly { key: ModuleKey; labelKey: string; hintKey: string }[] = [
  {
    key: "chat_enabled",
    labelKey: "adminCommunity.overview.chat",
    hintKey: "adminCommunity.overview.userUserMessages",
  },
  {
    key: "connections_enabled",
    labelKey: "adminCommunity.overview.network",
    hintKey: "adminCommunity.overview.invitationsMemberMemberConnections",
  },
  {
    key: "events_enabled",
    labelKey: "adminCommunity.overview.events",
    hintKey: "adminCommunity.overview.calendarRsvp",
  },
  {
    key: "qa_enabled",
    labelKey: "adminCommunity.overview.qa",
    hintKey: "adminCommunity.overview.qSessions",
  },
  {
    key: "polls_enabled",
    labelKey: "adminCommunity.overview.polls",
    hintKey: "adminCommunity.overview.pollsVoting",
  },
  {
    key: "contributor_program_enabled",
    labelKey: "adminCommunity.overview.contributorProgram",
    hintKey: "adminCommunity.overview.guestSubmissions",
  },
  {
    key: "badges_enabled",
    labelKey: "adminCommunity.overview.badges",
    hintKey: "adminCommunity.overview.profileBadges",
  },
  {
    key: "push_enabled",
    labelKey: "adminCommunity.overview.pushNotifications",
    hintKey: "adminCommunity.overview.pushNotificationsHint",
  },
  {
    key: "clubs_enabled",
    labelKey: "adminCommunity.overview.discussionClubs",
    hintKey: "adminCommunity.overview.lastingMemberMemberDiscussion",
  },
  {
    key: "expert_requests_enabled",
    labelKey: "adminCommunity.overview.expertRequests",
    hintKey: "adminCommunity.overview.expertRequestsHint",
  },
];

const TTL_OPTIONS = ["off", "86400", "604800", "7776000"] as const;
type TtlOption = (typeof TTL_OPTIONS)[number];

const TTL_LABEL_KEYS: Record<TtlOption, string> = {
  off: "adminCommunity.overview.ttlOff",
  "86400": "adminCommunity.overview.ttl24h",
  "604800": "adminCommunity.overview.ttl7d",
  "7776000": "adminCommunity.overview.ttl90d",
};

const MODULES_QUERY_KEY = ["admin-community-modules"];

export function CommunityModulesCard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const modulesQ = useQuery({
    queryKey: MODULES_QUERY_KEY,
    queryFn: fetchCommunityModules,
    staleTime: 30_000,
  });
  const saveM = useMutation({
    mutationFn: (patch: Partial<CommunityModulesSettings>) => updateCommunityModules(patch),
    onSuccess: (next) => {
      qc.setQueryData(MODULES_QUERY_KEY, next);
      qc.invalidateQueries({ queryKey: ["site_settings_public"] });
      toast.success(t("adminCommunity.overview.saved"));
    },
    onError: () => toast.error(t("adminCommunity.overview.failedSave")),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t("adminCommunity.overview.moduleAvailability")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t("adminCommunity.overview.disablingModuleHidesFrom")}
        </p>
        {modulesQ.data ? (
          <ModulesForm modules={modulesQ.data} saving={saveM.isPending} onSave={saveM.mutate} />
        ) : modulesQ.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            {t("adminCommunity.overview.modulesFailed")}
            <Button size="sm" variant="outline" onClick={() => modulesQ.refetch()}>
              {t("adminCommunity.overview.retry")}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("adminCommunity.overview.modulesLoading")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ModulesForm({
  modules,
  saving,
  onSave,
}: {
  modules: CommunityModulesSettings;
  saving: boolean;
  onSave: (patch: Partial<CommunityModulesSettings>) => void;
}) {
  const { t } = useTranslation();
  const ttl =
    TTL_OPTIONS.find((option) => option === String(modules.default_message_ttl_seconds)) ?? "off";
  return (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {MODULES.map(({ key, labelKey, hintKey }) => (
          <SettingToggle
            key={key}
            label={t(labelKey)}
            hint={t(hintKey)}
            checked={modules[key]}
            disabled={saving}
            onCheckedChange={(enabled) => onSave({ [key]: enabled })}
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-x-3 gap-y-5 border-t border-border/60 pt-4 md:grid-cols-2">
        <AdminFormEnumRow
          label={t("adminCommunity.overview.defaultMessageTtl")}
          hint={t("adminCommunity.overview.defaultMessageTtlHint")}
          value={ttl}
          options={TTL_OPTIONS}
          labelFor={(option) => t(TTL_LABEL_KEYS[option])}
          disabled={saving}
          onValueChange={(option) =>
            onSave({ default_message_ttl_seconds: option === "off" ? null : Number(option) })
          }
        />
        <AdminFormEnumRow
          label={t("adminCommunity.overview.attachmentRetention")}
          hint={t("adminCommunity.overview.attachmentRetentionHint")}
          value={String(modules.attachment_retention_days)}
          options={ATTACHMENT_RETENTION_OPTIONS.map(String)}
          labelFor={(days) =>
            days === "0"
              ? t("adminCommunity.overview.retentionForever")
              : t("adminCommunity.overview.retentionDays", { count: Number(days) })
          }
          disabled={saving}
          onValueChange={(days) =>
            onSave({ attachment_retention_days: attachmentRetentionDays(days) })
          }
        />
      </div>
    </>
  );
}
