// Wybór klubu dyskusyjnego. Widget zapisuje końcówkę adresu (`/club/<slug>`), a
// redaktor widzi nazwę klubu.
//
// Kluby czyta się wyłącznie przez RPC, które samo stosuje widoczność: lista ma
// najwyżej 200 pozycji i nie przyjmuje frazy, więc szukamy w niej tutaj.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { fetchClubBySlug, fetchClubList } from "@/lib/clubs/api";
import { RecordPicker, type RecordSource } from "./RecordPicker";

interface ClubOption {
  id: string;
  name_pl: string | null;
  name_en: string | null;
}

const toOption = (club: { slug: string; name_pl: string; name_en: string }): ClubOption => ({
  id: club.slug,
  name_pl: club.name_pl,
  name_en: club.name_en,
});

const CLUBS: RecordSource<ClubOption> = {
  key: "builder-club-picker",
  search: async (phrase) => {
    const { rows } = await fetchClubList({ limit: 200 });
    const needle = phrase.toLocaleLowerCase();
    return rows
      .map(toOption)
      .filter((club) =>
        [club.name_pl, club.name_en, club.id].some((text) =>
          text?.toLocaleLowerCase().includes(needle),
        ),
      )
      .slice(0, 20);
  },
  fetchOne: async (slug) => {
    const club = await fetchClubBySlug(slug);
    return club && toOption(club);
  },
};

interface Props {
  value: string;
  onChange: (slug: string) => void;
  /** Język treści: nazwa stoi tak, jak na edytowanej wersji strony. */
  lang: "pl" | "en";
}

export function ClubPicker({ value, onChange, lang }: Props) {
  const { t } = useTranslation();
  return (
    <RecordPicker
      source={CLUBS}
      value={value}
      labelOf={(club) =>
        (lang === "pl" ? club.name_pl || club.name_en : club.name_en || club.name_pl) || club.id
      }
      onPick={(club) => onChange(club.id)}
      onClear={() => onChange("")}
      placeholder={t("builder.clubPicker.search")}
      clearLabel={t("builder.clubPicker.clear")}
    />
  );
}
