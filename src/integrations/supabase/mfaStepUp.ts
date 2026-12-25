// WSPÓLNA KONTROLA DRUGIEGO SKŁADNIKA dla każdej ścieżki personelu.
//
// Sesja `aal1` osoby, która MA zweryfikowany drugi składnik, znaczy: ktoś zna
// hasło, ale składnika nie pokazał. Warunek siedział wyłącznie w ciele
// `roleMiddleware`, więc bramki sprawdzające rolę ręcznie (rozliczenia,
// zaproszenia, podszywanie się) przepuszczały taką sesję. Jedna definicja,
// żeby treść odmowy (`mfa_required`, po niej klient rozpoznaje step-up)
// i kierunek awarii były wszędzie te same.
//
// Moduł bez frameworka i bez kluczy: używa go middleware (`require-staff.ts`)
// i bramka serwerowa rozliczeń (`billing/diagnostics.server.ts`).

/** Wycinek klienta wołającego: jedno RPC o JEGO WŁASNYM koncie. */
export interface MfaStepUpClient {
  rpc(fn: "has_verified_mfa"): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}

/**
 * Rzuca, gdy konto ma drugi składnik, a sesja go nie przedstawiła. Konto bez
 * MFA przechodzi (wymuszenie zapisu to decyzja polityki, nie kodu). Fail
 * closed: brak odpowiedzi bazy to odmowa, brak `aal` w tokenie to `aal1`.
 */
export async function assertMfaStepUp(
  supabase: MfaStepUpClient,
  session: { userId: string; aal: string | null | undefined },
  label: string,
): Promise<void> {
  if (session.aal === "aal2") return;
  const { data: hasMfa, error } = await supabase.rpc("has_verified_mfa");
  if (error) {
    console.error(`[${label}] mfa lookup failed`, {
      userId: session.userId,
      message: error.message,
      code: error.code,
    });
    throw new Error(`Forbidden: could not verify MFA status (${error.message})`);
  }
  if (hasMfa === true) {
    throw new Error(
      `Forbidden: mfa_required - verify your second factor (aal2) to perform ${label} actions`,
    );
  }
}
