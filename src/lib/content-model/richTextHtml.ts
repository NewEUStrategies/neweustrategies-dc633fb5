// Treść pola z formatowaniem zapisana jako zwykły tekst.
//
// Akordeon, zakładki i „Pokaż więcej" miały dawniej zwykłe pole wielowierszowe,
// więc zapisane treści bywają tekstem z podziałami wierszy i bez ani jednego
// znacznika. HTML takie podziały zlewa, dlatego panel i strona czytają je tą
// samą regułą: pusty wiersz rozdziela akapity, pojedynczy zostaje podziałem.

const TAG = /<\/?[a-z][^>]*>/i;

export function richTextHtml(stored: string): string {
  const text = stored.replace(/\r\n?/g, "\n").trim();
  if (!text.includes("\n") || TAG.test(text)) return stored;
  const paragraphs = text.split(/\n\s*\n/).map((lines) => lines.replace(/\n/g, "<br>"));
  // Jeden akapit bez `<p>`: jego marginesy przesunęłyby treść już wydanych stron.
  return paragraphs.length === 1 ? paragraphs[0] : paragraphs.map((p) => `<p>${p}</p>`).join("");
}
