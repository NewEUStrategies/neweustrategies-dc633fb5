// Przycisk „Odsłuchaj" we wpisie: to samo nagranie, co karta w pasku bocznym -
// plik wgrany przez redakcję, a bez niego lektor wpisu. Gra je wspólny
// odtwarzacz strony, więc działa dla każdego czytelnika i nie urywa się przy
// przejściu na inną stronę.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-tts-player";
import { ListenButton } from "@/components/TtsPlayer";
import { supabase } from "@/integrations/supabase/client";
import { useGlobalAudioPlayer } from "@/lib/audio/global-player";
import type { CurrentPostCtx } from "@/lib/content-model/postContext";

type Lang = "pl" | "en";

/** Adres nagrania wgranego przez redakcję; `null` = czyta lektor. */
async function uploadedAudio(postId: string, lang: Lang): Promise<string | null> {
  const { data } = await supabase
    .from("posts")
    .select("audio_url_pl, audio_url_en")
    .eq("id", postId)
    .maybeSingle();
  return (lang === "en" ? data?.audio_url_en : data?.audio_url_pl) || null;
}

export function PostListenButton({
  post,
  postId,
  lang,
  label,
}: {
  post: CurrentPostCtx;
  postId: string;
  lang: Lang;
  label: string;
}) {
  const { t } = useTranslation();
  const player = useGlobalAudioPlayer();
  const [starting, setStarting] = useState(false);
  const active = player.isActive(postId, lang);
  const failed = active && player.status === "error";

  const start = async () => {
    setStarting(true);
    try {
      await player.loadAndPlay({
        postId,
        lang,
        title: (lang === "en" ? post.title_en : post.title_pl) || post.title_pl || "",
        author: post.author?.name ?? null,
        audioUrl: await uploadedAudio(postId, lang),
        postHref: window.location.pathname + window.location.search,
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <ListenButton
      label={label}
      loading={starting || (active && player.status === "loading")}
      playing={active && player.status === "playing"}
      error={failed ? t("ttsPlayer.errors.loadFailed", { lng: lang }) : null}
      onClick={() => void (active && !failed ? player.toggle() : start())}
    />
  );
}
