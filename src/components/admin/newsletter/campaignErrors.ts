// Kody błędów kampanii newslettera -> zdanie dla operatora. Serwer rzuca kody
// maszynowe (`campaign_not_editable`, `send_stalled:12`), a ekran edytora
// i lista mają mówić o nich tak samo. Nieznany komunikat wraca bez zmian.
type Translate = (key: string, options?: Record<string, unknown>) => string;

export function campaignErrorText(message: string, t: Translate): string {
  const stalled = /^send_stalled:(\d+)/.exec(message);
  if (stalled) return t("adminNewsletter.campaigns.sendStalled", { count: Number(stalled[1]) });
  if (message.startsWith("recipient_log_failed")) {
    return t("adminNewsletter.campaigns.recipientLogFailed");
  }
  switch (message) {
    case "campaign_not_editable":
      return t("adminNewsletter.campaigns.notEditable");
    case "campaign_not_sendable":
      return t("adminNewsletter.campaigns.notSendable");
    case "campaign_not_deletable":
      return t("adminNewsletter.campaigns.notDeletable");
    default:
      return message;
  }
}
