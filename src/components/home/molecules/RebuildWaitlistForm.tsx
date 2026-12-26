import { useId, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FloatingInput } from "@/components/ui/floating-input";
import { submitContactMessage } from "@/lib/contact.functions";
import { CONTACT_FIELD_LIMITS } from "@/lib/forms/contactLimits";
import {
  rebuildWaitlistCopy,
  rebuildWaitlistInput,
  rebuildWaitlistPayload,
} from "@/lib/forms/rebuildWaitlist";

export function RebuildWaitlistForm({ lang }: { lang: "pl" | "en" }) {
  const copy = rebuildWaitlistCopy[lang];
  const submit = useServerFn(submitContactMessage);
  const id = useId();
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "pending" | "success">("idle");
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "idle") return;
    const parsed = rebuildWaitlistInput.safeParse({ email, consent, lang });
    if (!parsed.success) {
      setError(copy.invalid);
      return;
    }
    setState("pending");
    setError("");
    try {
      const result = await submit({ data: rebuildWaitlistPayload(parsed.data) });
      if (!result.ok || !result.id) throw new Error("waitlist not saved");
      setState("success");
    } catch {
      setError(copy.error);
      setState("idle");
    }
  }

  return (
    <div className="mt-8 max-w-xl rounded-lg border border-border bg-card p-5 sm:p-6">
      <p id={`${id}-title`} className="text-lg font-semibold text-foreground">
        {copy.title}
      </p>
      {state === "success" ? (
        <p role="status" className="mt-4 text-sm text-foreground">
          {copy.success}
        </p>
      ) : (
        <form
          aria-labelledby={`${id}-title`}
          onSubmit={onSubmit}
          className="mt-4 space-y-4"
          aria-busy={state === "pending"}
        >
          <FloatingInput
            label={copy.email}
            type="email"
            name="email"
            autoComplete="email"
            required
            maxLength={CONTACT_FIELD_LIMITS.email}
            value={email}
            disabled={state === "pending"}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label className="flex items-start gap-3 text-sm text-foreground">
            <input
              type="checkbox"
              required
              checked={consent}
              disabled={state === "pending"}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-1 size-4 shrink-0 accent-primary"
            />
            <span>{copy.consent}</span>
          </label>
          <p className="text-xs text-muted-foreground">
            {copy.note}{" "}
            <Link to="/polityka-prywatnosci" className="underline underline-offset-4">
              {copy.privacy}
            </Link>
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            disabled={state === "pending" || !consent || !email.trim()}
            className="w-full sm:w-auto"
          >
            {state === "pending" ? copy.pending : copy.submit}
          </Button>
        </form>
      )}
    </div>
  );
}
