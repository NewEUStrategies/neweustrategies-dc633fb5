// Jedno zapytanie do modelu językowego przez bramkę AI Lovable (ten sam
// LOVABLE_API_KEY co poczta). Wspólne dla tłumaczeń i podpowiedzi SEO.
//
// Każde polecenie prosi o tablicę napisów JSON. Odpowiedź parsujemy obronnie
// (model bywa że owija ją płotkiem kodu), a zły kształt jest twardym błędem.
const GATEWAY_URL =
  process.env.AI_GATEWAY_URL || "https://ai.gateway.lovable.dev/v1/chat/completions";

export type AiMessagePart =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface AiMessage {
  role: "system" | "user";
  content: string | AiMessagePart[];
}

interface AiQuestion {
  model: string;
  temperature: number;
  messages: AiMessage[];
  signal?: AbortSignal;
}

/** `null` = bramka nie jest skonfigurowana; komunikat układa wywołujący. */
export const aiApiKey = (): string | null => process.env.LOVABLE_API_KEY || null;

function stripFences(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return fence ? fence[1] : trimmed;
}

export async function askForStrings(
  apiKey: string,
  { model, temperature, messages, signal }: AiQuestion,
): Promise<string[]> {
  const res = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, temperature, messages }),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`AI gateway ${res.status}: ${detail.slice(0, 300)}`);
  }
  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("AI gateway returned empty completion");
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFences(content));
  } catch {
    throw new Error("AI gateway returned non-JSON payload");
  }
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
    throw new Error("AI gateway returned malformed array");
  }
  return parsed as string[];
}
