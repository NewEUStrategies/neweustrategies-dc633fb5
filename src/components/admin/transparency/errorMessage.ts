// Komunikat błędu z Supabase/PostgREST albo z walidacji formularza panelu
// przejrzystości - osobny moduł, bo plik komponentów eksportuje wyłącznie
// komponenty (react-refresh).
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}
