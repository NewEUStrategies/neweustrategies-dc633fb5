// Dane eksperta w treści karty (`team-member`, `author-profile-card`): co
// zapisać po wyborze osoby i co przy odświeżeniu. Czysty moduł - oba edytory
// biorą z niego tę samą regułę i różnią się tylko kluczem biogramu.
import { isAccountPhoto } from "@/lib/media/publicUrl";
import { htmlToPlainText } from "@/lib/sanitizePure";
import type { ExpertHydration } from "./hydration";

type Patch = Record<string, string | string[]>;

/** Pola profilu wpisane ręcznie po powiązaniu - odświeżenie ich nie rusza. */
const OWN_FIELDS = "authorOwnFields";

/** Dane osoby, których profil nie podaje: wpisane ręcznie, dotyczą poprzednika. */
const PERSON_ONLY_FIELDS = ["email", "phone", "facebook", "instagram", "youtube"] as const;

export type ExpertBioField = "bio" | "description";

function profileFields(h: ExpertHydration, bioField: ExpertBioField): Record<string, string> {
  // Opis karty autora to zwykły tekst: znaczniki HTML z profilu pokazałyby się
  // czytelnikowi dosłownie.
  const bio = (value: string | null): string =>
    bioField === "description" ? htmlToPlainText(value) : (value ?? "");
  return {
    photo: h.photo ?? "",
    name: h.name ?? "",
    position_pl: h.positionPl ?? "",
    position_en: h.positionEn ?? "",
    [`${bioField}_pl`]: bio(h.bioPl),
    [`${bioField}_en`]: bio(h.bioEn),
    x: h.x ?? "",
    linkedin: h.linkedin ?? "",
    website: h.website ?? "",
  };
}

const PROFILE_FIELD_KEYS: ReadonlySet<string> = new Set([
  "photo",
  "name",
  "position_pl",
  "position_en",
  "bio_pl",
  "bio_en",
  "description_pl",
  "description_en",
  "x",
  "linkedin",
  "website",
]);

function ownFields(content: Readonly<Record<string, unknown>>): string[] | null {
  const stored = content[OWN_FIELDS];
  return Array.isArray(stored)
    ? stored.filter((key): key is string => typeof key === "string")
    : null;
}

/**
 * Zmiany treści po wczytaniu profilu. Nowa osoba zastępuje komplet danych (czego
 * jej profil nie ma, to znika), żeby karta nie łączyła dwóch osób. Ta sama osoba
 * to odświeżenie: ręczne wpisy zostają.
 */
export function linkedExpertPatch(
  content: Readonly<Record<string, unknown>>,
  h: ExpertHydration,
  bioField: ExpertBioField,
): Patch {
  const fields = profileFields(h, bioField);
  const link = { authorId: h.authorId, authorSlug: h.authorSlug ?? "" };
  if (content.authorId !== h.authorId) {
    const cleared = Object.fromEntries(PERSON_ONLY_FIELDS.map((key) => [key, ""]));
    return { ...link, ...fields, ...cleared, [OWN_FIELDS]: [] };
  }
  // Starsze karty nie wiedzą, co wpisano ręcznie: wpis bez odpowiednika w profilu
  // uznajemy za ręczny, żeby odświeżenie go nie wyczyściło. Wyjątkiem jest kopia
  // zdjęcia z konta: gdy właściciel je ukrył, odświeżenie ma ją zdjąć z karty.
  const photo = typeof content.photo === "string" ? content.photo : "";
  const isPhotoCopy = photo === h.hiddenPhoto || isAccountPhoto(photo, h.authorId);
  const own =
    ownFields(content) ??
    Object.keys(fields).filter(
      (key) => fields[key] === "" && Boolean(content[key]) && !(key === "photo" && isPhotoCopy),
    );
  const refreshed = Object.entries(fields).filter(([key]) => !own.includes(key));
  return { ...link, ...Object.fromEntries(refreshed), [OWN_FIELDS]: own };
}

/** Zapis przy ręcznej zmianie pola powiązanej karty; `null` = nic do zapisania. */
export function ownFieldPatch(
  content: Readonly<Record<string, unknown>>,
  key: string,
): Patch | null {
  const own = ownFields(content);
  if (!own || !content.authorId || !PROFILE_FIELD_KEYS.has(key) || own.includes(key)) return null;
  return { [OWN_FIELDS]: [...own, key] };
}
