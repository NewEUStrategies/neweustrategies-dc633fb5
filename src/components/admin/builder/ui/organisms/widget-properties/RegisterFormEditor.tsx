// Organism: rejestracja. Pole, którego widget nie ustawia, działa jak w rejestracji
// całej witryny, więc panel pokazuje tamte ustawienia zamiast stałych wartości.
import { useMemo } from "react";
import { useRegistrationFields } from "@/lib/auth/registrationFields";
import { registerFormFields } from "@/lib/builder/formSchemas";
import { SchemaEditor } from "../SchemaFields";
import type { EditorProps } from "./shared";

export function RegisterFormEditor({ c, lang, setContent }: Omit<EditorProps, "updateContent">) {
  const site = useRegistrationFields(lang);
  const fields = useMemo(() => registerFormFields(site), [site]);
  return <SchemaEditor fields={fields} content={c} lang={lang} setContent={setContent} />;
}
