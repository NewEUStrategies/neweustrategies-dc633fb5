// PROŚBA O DRUGI SKŁADNIK PRZY WEJŚCIU DO PANELU.
//
// Formularz logowania hasłem pyta o kod sam, ale sesja powstaje też inną drogą
// (Google, link z wiadomości, zapamiętana karta). Funkcje serwerowe panelu takiej
// sesji odmawiają, więc bez tego okna każdy ekran pokazywałby osobny błąd odczytu.
// Treść wraca po podaniu kodu; rezygnacja wylogowuje (`MfaChallenge`).
import { useEffect, useState, type ReactNode } from "react";
import { MfaChallenge } from "@/components/auth/MfaChallenge";
import { useAuth } from "@/hooks/useAuth";
import { isMfaChallengeRequired } from "@/lib/auth/mfa";

export function AdminStepUpGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const token = session?.access_token;
  const [required, setRequired] = useState(false);

  // Każdy nowy token pytamy od nowa: potwierdzenie kodu w innej karcie też go zmienia.
  useEffect(() => {
    let active = true;
    isMfaChallengeRequired()
      .then((value) => {
        if (active) setRequired(value);
      })
      // Nieznany poziom sesji niczego nie otwiera: decyzję i tak podejmuje serwer.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);

  const close = () => setRequired(false);
  if (!required) return <>{children}</>;
  return <MfaChallenge open onVerified={close} onCancel={close} />;
}
