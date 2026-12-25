// Wybór osoby z publicznych profili platformy. Zapisuje się jej identyfikator,
// a strona bierze z profilu bieżące imię, zdjęcie i adres.
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { escapeLike } from "@/lib/admin/listFilters";
import { RecordPicker, type RecordSource } from "./RecordPicker";

export interface ProfileHit {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
}

const COLUMNS = "id, display_name, avatar_url";

const PROFILES: RecordSource<ProfileHit> = {
  key: "builder-profile-picker",
  search: async (phrase) => {
    const q = escapeLike(phrase);
    let query = supabase.from("profiles_public").select(COLUMNS);
    if (q) query = query.ilike("display_name", `%${q}%`);
    const { data, error } = await query.order("display_name").limit(20);
    if (error) throw error;
    // Kolumny widoku są w typach opcjonalne, a wiersz bez id nie ma czego zapisać.
    return ((data ?? []) as ProfileHit[]).filter((profile) => profile.id);
  },
  fetchOne: async (id) => {
    const { data, error } = await supabase
      .from("profiles_public")
      .select(COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data as ProfileHit | null;
  },
};

interface Props {
  value: string;
  onPick: (hit: ProfileHit) => void;
  onClear: () => void;
}

export function ProfilePicker({ value, onPick, onClear }: Props) {
  const { t } = useTranslation();
  return (
    <RecordPicker
      source={PROFILES}
      value={value}
      labelOf={(profile) => profile.display_name || profile.id}
      leading={(profile) =>
        profile.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="h-5 w-5 rounded-[6px] object-cover" />
        ) : (
          <span className="h-5 w-5 shrink-0 rounded-[6px] bg-muted-foreground/20" />
        )
      }
      onPick={onPick}
      onClear={onClear}
      placeholder={t("builder.picker.searchProfiles")}
      clearLabel={t("builder.picker.unbindProfile")}
    />
  );
}
