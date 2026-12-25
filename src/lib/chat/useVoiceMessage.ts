// Wiadomość głosowa od naciśnięcia mikrofonu do wysłania. Nagranie czeka na
// decyzję użytkownika, a po nieudanym wysłaniu wraca do ponowienia.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { uploadChatAttachment } from "./attachments";
import { sendErrorKey } from "./sendErrors";
import type { SendMessageInput } from "./useMessages";
import { useVoiceRecorder, type RecordedVoice } from "./voice";

export interface VoiceMessage {
  readonly supported: boolean;
  readonly recording: boolean;
  /** Długość trwającego nagrania w sekundach. */
  readonly elapsed: number;
  /** Nagranie do odsłuchu przed wysłaniem. */
  readonly recorded: RecordedVoice | null;
  /** Postęp wysyłania w procentach; `null`, gdy nic nie wychodzi. */
  readonly uploading: number | null;
  readonly start: () => void;
  readonly stop: () => void;
  readonly cancel: () => void;
  readonly discard: () => void;
  readonly send: () => void;
}

export function useVoiceMessage(
  conversationId: string,
  onUploaded: (attachment: NonNullable<SendMessageInput["attachment"]>) => void,
): VoiceMessage {
  const { t } = useTranslation();
  const { user, tenantId } = useAuth();
  const [recorded, setRecorded] = useState<RecordedVoice | null>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const recorder = useVoiceRecorder({
    onLimitReached: setRecorded,
    onError: (kind) =>
      toast.error(kind === "denied" ? t("chat.voice.micDenied") : t("chat.voice.unsupported")),
  });

  const send = async () => {
    if (!recorded || !user || !tenantId) return;
    setRecorded(null);
    setUploading(0);
    try {
      const uploaded = await uploadChatAttachment({
        file: recorded.file,
        tenantId,
        conversationId,
        userId: user.id,
        onProgress: setUploading,
      });
      onUploaded({ ...uploaded, duration: recorded.durationSeconds });
    } catch (error) {
      toast.error(t(sendErrorKey(error) ?? "chat.uploadFailed"));
      setRecorded(recorded);
    } finally {
      setUploading(null);
    }
  };

  return {
    supported: recorder.supported,
    recording: recorder.state !== "idle",
    elapsed: recorder.elapsed,
    recorded,
    uploading,
    start: () => void recorder.start(),
    stop: () => void recorder.finish().then(setRecorded),
    cancel: recorder.cancel,
    discard: () => setRecorded(null),
    send: () => void send(),
  };
}
