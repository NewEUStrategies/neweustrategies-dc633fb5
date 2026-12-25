// Listy wyboru z danych serwisu: menu i temat klubów. Widget zapisuje klucz,
// redaktor widzi nazwę, a wybór usunięty z serwisu zostaje na liście pod kluczem.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ChoiceSelect, withStored } from "@/components/admin/editor-panel/fields/ChoiceSelect";
import { optionsWithCurrent, topicLabel } from "@/lib/clubs/topicCatalog";
import { useClubTopics } from "@/lib/clubs/useClubTopics";
import { menusListQueryOptions } from "@/lib/menus/queries";

interface Props {
  value: string;
  onChange: (key: string) => void;
}

export function MenuPicker({ value, onChange }: Props) {
  const { data = [] } = useQuery(menusListQueryOptions);
  const menus = data.map((menu) => ({ value: menu.key, label: menu.name || menu.key }));
  return <ChoiceSelect value={value} onChange={onChange} options={withStored(menus, value)} />;
}

export function ClubTopicPicker({ value, onChange, lang }: Props & { lang: "pl" | "en" }) {
  const { t } = useTranslation();
  const { topics } = useClubTopics();
  const options = optionsWithCurrent(topics, value, lang).map(({ key }) => ({
    value: key,
    label: topicLabel(key, lang, topics),
  }));
  return (
    <ChoiceSelect
      value={value}
      onChange={onChange}
      options={[{ value: "", label: t("builder.schemaField.allTopics") }, ...options]}
    />
  );
}
