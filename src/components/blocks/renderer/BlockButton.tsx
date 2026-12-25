import { LinkOrText } from "@/components/atoms/LinkOrText";
import { realHref } from "@/lib/content/linkAddress";

const VARIANTS: Readonly<Record<string, string>> = {
  outline: "border border-primary text-primary hover:bg-primary/10",
  ghost: "text-primary hover:bg-primary/10",
};

/** Przycisk bloku i grupy przycisków. Bez adresu zostaje sam wygląd: link „#" skakał na górę strony. */
export function BlockButton({
  label,
  href,
  variant,
}: {
  label: string;
  href: unknown;
  variant: string;
}) {
  const look = VARIANTS[variant] ?? "bg-primary text-primary-foreground hover:bg-primary/90";
  return (
    <LinkOrText
      href={realHref(href)}
      className={`inline-flex items-center px-4 py-2 rounded-[6px] text-sm font-medium ${look}`}
    >
      {label}
    </LinkOrText>
  );
}
