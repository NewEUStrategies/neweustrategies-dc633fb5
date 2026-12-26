// Organizm: panel edytora wizualnego (Builder / "Elementor"). Trzyma lokalny
// wybór języka kanwy; treść wpina się do formularza przez `set`.
import { useState, type ComponentProps } from "react";
import { Builder } from "@/components/admin/builder/Builder";
import type { BuilderDocument } from "@/lib/builder/types";
import { useAdminLang } from "@/lib/builder/labelsEn";
import { EditedPostProvider } from "./EditedPostProvider";

type EditedPost = Omit<ComponentProps<typeof EditedPostProvider>, "lang" | "children">;

export function BuilderPane({
  form,
  data,
  set,
  initialLang,
  reviewPane,
}: EditedPost & {
  set: (k: "builder_data", v: BuilderDocument) => void;
  initialLang?: "pl" | "en";
} & Pick<ComponentProps<typeof Builder>, "reviewPane">) {
  // Seed the canvas language from the admin UI language so an English admin
  // does not land on the Polish content tab (and Polish editor chrome).
  const adminLang = useAdminLang();
  const [lang, setLang] = useState<"pl" | "en">(initialLang ?? adminLang);
  return (
    <EditedPostProvider form={form} data={data} lang={lang}>
      <Builder
        value={form.builder_data}
        onChange={(v) => set("builder_data", v)}
        lang={lang}
        onLangChange={setLang}
        reviewPane={reviewPane}
      />
    </EditedPostProvider>
  );
}
