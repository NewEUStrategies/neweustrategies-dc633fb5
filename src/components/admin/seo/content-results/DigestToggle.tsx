// Molekuła: włącznik poniedziałkowego podsumowania na własny e-mail.
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { readDigestSubscription, saveDigestSubscription } from "@/lib/seo/seoDigestSubscription";

export function DigestToggle() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const client = useQueryClient();
  const userId = user?.id ?? "";
  const queryKey = ["seo-digest-subscription", userId];
  const subscription = useQuery({
    queryKey,
    enabled: userId !== "",
    staleTime: 5 * 60_000,
    queryFn: readDigestSubscription,
  });
  const save = useMutation({
    mutationFn: (on: boolean) =>
      saveDigestSubscription(userId, on, i18n.language.startsWith("en") ? "en" : "pl"),
    onSuccess: (_, on) => {
      client.setQueryData(queryKey, on);
      toast.success(t(`adminContentResults.digest.${on ? "on" : "off"}`));
    },
    onError: () => toast.error(t("adminContentResults.digest.error")),
  });
  // Do czasu migracji nie ma czego włączyć - martwy przełącznik byłby zagadką.
  if (typeof subscription.data !== "boolean") return null;
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="seo-digest"
        checked={save.isPending ? save.variables : subscription.data}
        disabled={save.isPending}
        onCheckedChange={(on) => save.mutate(on)}
      />
      <div className="flex items-center gap-1">
        <Label htmlFor="seo-digest" className="font-normal">
          {t("adminContentResults.digest.label")}
        </Label>
        <TermHelp
          term={t("adminContentResults.digest.label")}
          text={t("adminContentResults.digest.help")}
        />
      </div>
    </div>
  );
}
