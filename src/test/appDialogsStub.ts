// Atrapa `@/lib/appDialogs` dla ekranów, których test steruje odpowiedzią przez
// podstawione `confirm`. Zachowuje asynchroniczność prawdziwego okna i oddaje
// treść pytania, więc asercje „co usłyszał redaktor" zostają bez zmian.
type Ask = (message: string) => boolean;

export function appDialogsStub() {
  const ask = (): Ask => {
    const stub = (window.confirm ?? globalThis.confirm) as Ask | undefined;
    if (!stub) throw new Error("test: podstaw `confirm`, ekran pyta o potwierdzenie");
    return stub;
  };
  return {
    confirmDialog: async ({ title }: { title: string }) => ask()(title),
    promptDialog: async () => null,
    subscribeAppDialog: () => () => undefined,
  };
}
