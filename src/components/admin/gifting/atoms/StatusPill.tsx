// Atom: pigulka statusu linku prezentowego.

export function StatusPill({
  status,
  label,
}: {
  status: "active" | "revoked" | "expired";
  label: string;
}) {
  const cls =
    status === "active"
      ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
      : status === "revoked"
        ? "bg-destructive/10 text-destructive border-destructive/20"
        : "bg-muted text-muted-foreground border-border";
  return (
    <span
      className={`inline-flex h-6 items-center justify-center whitespace-nowrap rounded-[6px] border px-2 text-[11px] font-semibold leading-none ${cls}`}
    >
      {label}
    </span>
  );
}
