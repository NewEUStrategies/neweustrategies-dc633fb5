// Organism: edytor widgetu "Zespół (siatka)" (`team-member-grid`).
//
// Lista osób, nagłówek sekcji i układ. Każda osoba to PEŁNA KARTOTEKA (rola
// w NES, afiliacja, projekty, kontakt, social media, dwa biogramy) - to jedyne
// miejsce, gdzie te dane się wpisuje, a renderer nie rysuje niczego, czego tu
// nie ma.
//
// CAŁY TEKST IDZIE ZE SŁOWNIKA (`builder.teamGridEditor.*`), bez ani jednego
// `l("…","…")`. To nie jest wybór stylu: bramki `check:i18n-hardcoded`
// i `monolingualUserText` trzymają repo w ratchecie per plik, a plik nieobecny
// na liście bazowej MUSI mieć zero. Nowy edytor z bliźniakami w kodzie
// dosypałby do długu kilkadziesiąt pozycji naraz.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import type { SchemaField } from "@/lib/builder/schemas";
import { LookSection, PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { PropField, ColorField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { EditorParts } from "../EditorParts";
import { teamGridColumns, teamGridRadius } from "@/lib/builder/teamGrid";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, newItemId, saveItems, type EditorProps, type Item } from "./shared";

const strOf = (v: unknown): string => (typeof v === "string" ? v : "");

/** Klucze social - te same i w panelu, i w rendererze. */
const SOCIAL_FIELDS = [
  { key: "x", label: "X", placeholder: "https://x.com/…" },
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/…" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/…" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/…" },
  { key: "youtube", label: "YouTube", placeholder: "https://youtube.com/…" },
  { key: "website", label: "Website", placeholder: "https://…" },
] as const;

/** Adres bez `/` i bez `http(s)://` strona czyta jak podstronę serwisu albo odrzuca. */
const LINK_RE = /^(https?:\/\/|\/)[^\s]+$/i;

/** Świeża osoba: same puste pola - zero danych przykładowych do publikacji. */
function blankMember(): Item {
  return {
    id: newItemId("tmg"),
    avatar: "",
    name: "",
    role_pl: "",
    role_en: "",
    department_pl: "",
    department_en: "",
    bio_pl: "",
    bio_en: "",
    fullBio_pl: "",
    fullBio_en: "",
    affiliation_pl: "",
    affiliation_en: "",
    projects_pl: "",
    projects_en: "",
    email: "",
    phone: "",
    profileHref: "",
    x: "",
    facebook: "",
    linkedin: "",
    instagram: "",
    youtube: "",
    website: "",
  };
}

export function TeamMemberGridEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const tg = (key: string): string => t(`builder.teamGridEditor.${key}`);

  // Kolumny i zaokrąglenie czytamy TĄ SAMĄ funkcją co renderer - panel
  // pokazuje to, co rysuje siatka (np. `columns: 5` z importu = 4 kolumny),
  // a lista wyboru zawsze ma zaznaczoną opcję ze swojego zbioru.
  const columns = teamGridColumns(c);
  const radius = teamGridRadius(c);
  const suffix = ` (${lang.toUpperCase()})`;

  const linkHint = (value: unknown) =>
    strOf(value) && !LINK_RE.test(strOf(value)) ? tg("invalidUrl") : undefined;

  /** Bez imienia osoba nie pojawia się w siatce - podpowiedź mówi to, zanim zniknie. */
  const fields = (member: Item): SchemaField[] => [
    {
      key: "avatar",
      type: "image",
      label: tg("avatar"),
      hint: tg("avatarHint"),
      recommendedSize: () => ({ width: 512, height: 512 }),
    },
    {
      key: "name",
      type: "text",
      label: tg("name"),
      hint: strOf(member.name) ? undefined : tg("nameHint"),
    },
    { key: "role", type: "i18nText", label: tg("role") },
    {
      key: "department",
      type: "i18nText",
      label: tg("department"),
      placeholder: tg("departmentPlaceholder"),
    },
    { key: "affiliation", type: "i18nText", label: tg("affiliation"), hint: tg("affiliationHint") },
    { key: "projects", type: "i18nText", label: tg("projects"), hint: tg("projectsHint") },
    { key: "bio", type: "i18nText", label: tg("bio"), hint: tg("bioHint"), rows: 3 },
    { key: "fullBio", type: "i18nHtml", label: tg("fullBio"), hint: tg("fullBioHint"), rows: 5 },
    {
      key: "email",
      type: "text",
      label: tg("email"),
      placeholder: "osoba@example.org",
      group: tg("contact"),
    },
    {
      key: "phone",
      type: "text",
      label: tg("phone"),
      placeholder: "+48 …",
      group: tg("contact"),
    },
    {
      key: "profileHref",
      type: "url",
      label: tg("profileHref"),
      placeholder: "/author/…",
      hint: linkHint(member.profileHref),
      group: tg("contact"),
    },
    ...SOCIAL_FIELDS.map((field): SchemaField => ({
      ...field,
      type: "url",
      hint: linkHint(member[field.key]),
      group: tg("social"),
    })),
  ];

  return (
    <EditorParts
      look={
        <LookSection>
          <PropField label={tg("columns")}>
            <SegmentedControl
              label={tg("columns")}
              value={String(columns)}
              options={["2", "3", "4"].map((value) => ({ value, label: value }))}
              onChange={(value) => setContent("columns", Number(value))}
            />
          </PropField>
          <PropField label={tg("radius")} hint={tg("radiusHint")}>
            {/* Wspólny atom pola z zakresem: wyczyszczenie pola w trakcie
              pisania NIE zapisuje zera (dawny `Number("") || 0` dawał
              ostre rogi w dokumencie i krok historii), a poza zakresem
              wartość klampuje się dopiero przy zatwierdzeniu. */}
            <ClampedNumberInput
              value={radius}
              min={0}
              max={48}
              onCommit={(v) => {
                // Samo wejście i wyjście z pola (blur zatwierdza draft) nie
                // jest zmianą - bez tego dokument dostawał krok historii.
                if (v !== undefined && v !== radius) setContent("radius", v);
              }}
            />
          </PropField>
          {/* Akcent maluje wyłącznie okno z opisem osoby. */}
          {c.openPopup !== false && (
            <PropField label={tg("accent")} hint={tg("accentHint")}>
              <ColorField
                value={strOf(c.accentColor)}
                onChange={(v) => setContent("accentColor", v ?? "")}
              />
            </PropField>
          )}
          <PropField label={tg("grayscale")} hint={tg("grayscaleHint")} inline>
            <Switch
              checked={c.grayscale !== false}
              onCheckedChange={(v) => setContent("grayscale", v)}
            />
          </PropField>
        </LookSection>
      }
    >
      <SchemaItemList
        label={tg("members")}
        items={itemsOf(c, "members")}
        onChange={saveItems("members", props)}
        lang={lang}
        title="name"
        fields={fields}
        create={blankMember}
        duplicate={(member) => ({ ...member, id: newItemId("tmg") })}
      />

      <PropField label={tg("openPopup")} hint={tg("openPopupHint")} inline>
        <Switch
          checked={c.openPopup !== false}
          onCheckedChange={(v) => setContent("openPopup", v)}
        />
      </PropField>

      <PanelSection id="content.sectionHeader" title={tg("sectionHeader")}>
        <PropField label={tg("badge") + suffix}>
          <Input
            value={strOf(c[`badge_${lang}`])}
            onChange={(e) => setContent(`badge_${lang}`, e.target.value)}
            className="text-xs"
            placeholder={tg("badgePlaceholder")}
          />
        </PropField>
        <PropField label={tg("heading") + suffix}>
          <Input
            value={strOf(c[`heading_${lang}`])}
            onChange={(e) => setContent(`heading_${lang}`, e.target.value)}
            className="text-xs"
          />
        </PropField>
        <PropField label={tg("intro") + suffix}>
          <Textarea
            value={strOf(c[`intro_${lang}`])}
            onChange={(e) => setContent(`intro_${lang}`, e.target.value)}
            rows={3}
            className="text-xs"
          />
        </PropField>
      </PanelSection>
    </EditorParts>
  );
}
