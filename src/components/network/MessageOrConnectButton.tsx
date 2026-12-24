// Komponent łączący DirectMessageButton i ConnectButton: w zależności od
// relacji z odbiorcą pokazuje albo przycisk wiadomości (gdy "connected"),
// albo zaproszenie do sieci kontaktów. Używany w miejscach, gdzie na
// pierwszym planie ma być akcja kontaktowa, a oba przyciski nie stoją obok
// siebie (np. karty w klubach, wyniki wyszukiwania osób).
import { useViewer } from "@/lib/network/useViewer";
import { ContactButtonPlaceholder } from "@/components/network/atoms/ContactButtonPlaceholder";
import { ConnectButton } from "@/components/network/ConnectButton";
import { DirectMessageButton } from "@/components/network/DirectMessageButton";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useConnectionStatuses, type ConnectionState } from "@/lib/network/useConnections";

export interface MessageOrConnectButtonProps {
  userId: string;
  displayName: string;
  displayAvatar?: string | null;
  /** Kompaktowy przycisk h-8 (listy, kafelki wyszukiwarki). */
  compact?: boolean;
  /** Tylko ikona - do wąskich pigułek i kart w gridzie. */
  iconOnly?: boolean;
  /** Widoczny podpis na każdej szerokości: „Napisz” albo stan zaproszenia. */
  showLabel?: boolean;
  className?: string;
  /**
   * Opcjonalny, znany z góry status relacji (np. z batchowanego RPC).
   * Gdy pominięty, komponent pobiera status samodzielnie.
   */
  connectionState?: ConnectionState;
}

export function MessageOrConnectButton({
  userId,
  displayName,
  displayAvatar,
  compact,
  iconOnly,
  showLabel,
  className,
  connectionState,
}: MessageOrConnectButtonProps) {
  const user = useViewer();
  const modules = useCommunityModules();
  const selfFetch = connectionState === undefined;

  const statusQ = useConnectionStatuses(
    selfFetch && modules.connections_enabled && user && user.id !== userId ? [userId] : [],
  );
  const resolved = connectionState ?? statusQ.data?.get(userId) ?? null;
  const isLoading = selfFetch && statusQ.isLoading;

  // Stabilny placeholder podczas ładowania - unikamy layout shiftu.
  if (isLoading) {
    return (
      <ContactButtonPlaceholder small={compact || iconOnly || showLabel} className={className} />
    );
  }

  if (resolved?.status === "connected") {
    return (
      <DirectMessageButton
        userId={userId}
        displayName={displayName}
        displayAvatar={displayAvatar}
        compact={compact}
        iconOnly={iconOnly}
        showLabel={showLabel}
        className={className}
        connectionState={resolved}
      />
    );
  }

  // Status nieznany (błąd odczytu, sieć wyłączona) - ani „Napisz", ani zaproszenie.
  if (!resolved) return null;
  return (
    <ConnectButton
      userId={userId}
      displayName={displayName}
      state={resolved}
      compact={compact}
      iconOnly={iconOnly}
      showLabel={showLabel}
      className={className}
    />
  );
}
