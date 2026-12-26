// Molekuła: propozycja tytułu i adresu z frazy głównej. Tylko do skopiowania -
// tytuł i adres mają swoje pola, a podmiana jednym kliknięciem gubiłaby pracę autora.
import { useTranslation } from "react-i18next";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { Button } from "@/components/ui/button";
import type { AnalysisEntityKind, NameSuggestion } from "@/lib/seo/contentAnalysis";

export function NameSuggestions({
  name,
  kind,
  hasKeyphrase,
  published,
}: {
  name: NameSuggestion;
  kind: AnalysisEntityKind;
  hasKeyphrase: boolean;
  published: boolean;
}) {
  const { t } = useTranslation();
  const heading = t("adminContentAnalysis.naming.title");
  const address = t("adminContentAnalysis.naming.address");
  return (
    <section className="flex flex-col gap-3">
      <header>
        <div className="flex items-center gap-1">
          <h4 className="m-0 text-sm font-semibold">{heading}</h4>
          <TermHelp term={heading} text={t("adminContentAnalysis.naming.help")} />
        </div>
        <p className="m-0 text-xs text-muted-foreground">
          {hasKeyphrase
            ? t("adminContentAnalysis.naming.pattern", {
                intent: t(`adminContentAnalysis.intents.${name.intent}.title`).toLowerCase(),
              })
            : t("adminContentAnalysis.naming.noKeyphrase")}
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <p className="m-0 text-xs font-medium">
            {t(`adminContentAnalysis.naming.heading.${kind}`)}
          </p>
          <ul className="m-0 list-none divide-y divide-border p-0">
            {name.titles.map(({ title, fits }) => (
              <li key={title} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 text-sm">
                  {title}
                  {!fits && (
                    <span className="block text-xs text-muted-foreground">
                      {t("adminContentAnalysis.naming.tooLong")}
                    </span>
                  )}
                </span>
                {hasKeyphrase && <CopyButton text={title} />}
              </li>
            ))}
          </ul>
        </div>
        {hasKeyphrase && (
          <div className="flex min-w-0 flex-col gap-3">
            <div>
              <p className="m-0 text-xs font-medium">{t("adminContentAnalysis.naming.inGoogle")}</p>
              <p className="m-0 mt-1 text-sm">{name.titles[0]?.serpTitle}</p>
            </div>
            <div>
              <div className="flex items-center gap-1">
                <p className="m-0 text-xs font-medium">{address}</p>
                <TermHelp term={address} text={t("adminContentAnalysis.naming.addressHelp")} />
              </div>
              {name.slugIsGood || published || !name.slug ? (
                <p className="m-0 text-xs text-muted-foreground">
                  {t(
                    `adminContentAnalysis.naming.${name.slugIsGood ? "addressGood" : "addressPublished"}`,
                  )}
                </p>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <code className="min-w-0 break-words text-sm">{name.slug}</code>
                  <CopyButton text={name.slug} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("adminContentAnalysis.naming.copied"));
    } catch {
      toast.error(t("adminContentAnalysis.naming.copyFailed"));
    }
  };
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-8 w-8 shrink-0"
      aria-label={t("adminContentAnalysis.naming.copy", { text })}
      onClick={copy}
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  );
}
