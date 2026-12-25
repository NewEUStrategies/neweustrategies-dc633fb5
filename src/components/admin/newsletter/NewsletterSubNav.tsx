// Zakładki sekcji /admin/newsletter/*.
import { useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminSectionNav } from "@/components/admin/shell/AdminSectionNav";
import { ensureI18n as ensureNewsletterAdminI18n } from "@/lib/i18n-newsletter-admin";
import {
  FileText,
  Inbox,
  LayoutDashboard,
  Mail,
  MailCheck,
  MailOpen,
  ScrollText,
  Send,
  ShieldCheck,
  Users,
  Megaphone,
} from "lucide-react";

const tabs = [
  {
    to: "/admin/newsletter/overview",
    key: "overview",
    icon: LayoutDashboard,
    labelKey: "adminNewsletter.nav.overview",
  },
  {
    to: "/admin/newsletter/inline",
    key: "inline",
    icon: Mail,
    labelKey: "adminNewsletter.nav.inline",
  },
  {
    to: "/admin/newsletter/popup",
    key: "popup",
    icon: Send,
    labelKey: "adminNewsletter.nav.popup",
  },
  {
    to: "/admin/newsletter/campaigns",
    key: "campaigns",
    icon: Megaphone,
    labelKey: "adminNewsletter.nav.campaigns",
  },
  {
    to: "/admin/newsletter/subscribers",
    key: "subscribers",
    icon: Users,
    labelKey: "adminNewsletter.nav.subscribers",
  },
  {
    to: "/admin/newsletter/deliverability",
    key: "deliverability",
    icon: ShieldCheck,
    labelKey: "adminNewsletter.nav.deliverability",
  },
  {
    to: "/admin/newsletter/outbox",
    key: "outbox",
    icon: Inbox,
    labelKey: "adminNewsletter.nav.outbox",
  },
  {
    to: "/admin/newsletter/system-emails",
    key: "system-emails",
    icon: MailCheck,
    labelKey: "adminNewsletter.nav.systemEmails",
  },
  {
    to: "/admin/newsletter/auth-logs",
    key: "auth-logs",
    icon: ScrollText,
    labelKey: "adminNewsletter.nav.authLogs",
  },
  {
    to: "/admin/newsletter/email-content",
    key: "email-content",
    icon: FileText,
    labelKey: "adminNewsletter.nav.emailContent",
  },
  {
    to: "/admin/newsletter/email-preview",
    key: "email-preview",
    icon: MailOpen,
    labelKey: "adminNewsletter.nav.emailPreview",
  },
] as const;

export function NewsletterSubNav() {
  ensureNewsletterAdminI18n();
  const { t } = useTranslation();

  return (
    <AdminSectionNav
      label={t("adminNewsletter.nav.sectionsNavLabel")}
      tabs={tabs.map((tab) => ({ to: tab.to, icon: tab.icon, label: t(tab.labelKey) }))}
    />
  );
}

/** Podstrony, których treść sama nie ma tytułu ekranu. */
const UNTITLED = new Set<string>([
  "inline",
  "popup",
  "deliverability",
  "outbox",
  "system-emails",
  "auth-logs",
  "email-content",
  "email-preview",
]);

/** Tytuł podstrony z nazwy jej zakładki - jedno źródło dla paska i nagłówka. */
export function NewsletterPageHeader() {
  const { t } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const tab = tabs.find((entry) => entry.to === pathname && UNTITLED.has(entry.key));
  return tab ? <AdminPageHeader icon={tab.icon} title={t(tab.labelKey)} /> : null;
}
