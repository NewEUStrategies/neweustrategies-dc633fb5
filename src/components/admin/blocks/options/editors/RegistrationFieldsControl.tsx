// O co pyta rejestracja. Pole, którego blok nie ustawia, działa jak w rejestracji
// całej witryny, więc przełącznik pokazuje tamto ustawienie.
import { useTranslation } from "react-i18next";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { Switch } from "@/components/ui/switch";
import { useRegistrationFields, type RegistrationFieldKey } from "@/lib/auth/registrationFields";
import { readAuthFlag } from "@/lib/content-model/authFormSettings";
import type { BlockFormText } from "@/lib/i18n-block-forms";
import { useBlockEditorLang } from "../../BlockEditorContext";
import type { BlockControlProps } from "../blockFields";

const FIELDS: ReadonlyArray<{ key: string; site: RegistrationFieldKey; label: BlockFormText }> = [
  { key: "showName", site: "first_name", label: "askName" },
  { key: "showPhone", site: "phone", label: "askPhone" },
  { key: "showCompany", site: "company", label: "askCompany" },
  { key: "showJob", site: "job", label: "askJob" },
  { key: "showLinkedin", site: "linkedin", label: "askLinkedin" },
];

export function RegistrationFieldsControl({ data, patch }: BlockControlProps) {
  const { t } = useTranslation();
  const site = useRegistrationFields(useBlockEditorLang());
  return FIELDS.map(({ key, site: siteKey, label }) => (
    <PanelField key={key} label={t(`blockForm.${label}`)} inline>
      <Switch
        checked={readAuthFlag(data, [key], site.isEnabled(siteKey))}
        onCheckedChange={(on) => patch({ [key]: on })}
      />
    </PanelField>
  ));
}
