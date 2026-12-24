// Kanał „pisze...": same broadcasty między uczestnikami, bez zapisu w bazie.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface TypingEvent {
  userId: string;
  /**
   * false = explicit "stopped typing" (broadcast on message send so the peer's
   * indicator clears immediately). Absent means typing - clients that predate
   * this field broadcast only { userId }, so the receiver must treat a missing
   * value as typing:true.
   */
  typing?: boolean;
}

// --- Shared typing-broadcast channels -------------------------------------
// Typing is peer-to-peer: BOTH participants must join the SAME realtime topic
// to exchange "typing" broadcasts, so the topic is STABLE - derived only from
// the conversation id. (The previous per-mount random suffix put every client
// on a private topic, so a peer's typing event never arrived and the indicator
// was dead code.)
//
// supabase dedupes channels by topic and throws if `.on()` runs after a channel
// has subscribed, so we cannot create a fresh stable-topic channel on each
// mount. Instead a single channel per conversation is ref-counted at module
// scope (same shape as chat presence): concurrent surfaces - StrictMode's
// double mount, a docked window plus the /messages page - share one
// subscription, and it is torn down only when the last subscriber releases it.
interface TypingChannelEntry {
  readonly channel: RealtimeChannel;
  readonly listeners: Set<(event: TypingEvent) => void>;
  refCount: number;
}

const typingChannels = new Map<string, TypingChannelEntry>();

export function acquireTypingChannel(
  conversationId: string,
  listener: (event: TypingEvent) => void,
): void {
  let entry = typingChannels.get(conversationId);
  if (!entry) {
    const listeners = new Set<(event: TypingEvent) => void>();
    // self:false - never echo our own ping back to us (the listener also
    // guards on userId, but this saves a needless round trip).
    // private:true - Realtime Authorization: RLS on realtime.messages admits
    // only members of THIS conversation within their current tenant, so a
    // stranger who knows the conversation UUID can no longer join the topic
    // to observe or spoof typing activity.
    const channel = supabase
      .channel(`chat-conv:${conversationId}`, {
        config: { private: true, broadcast: { self: false } },
      })
      .on("broadcast", { event: "typing" }, (payload) => {
        const data = (payload as { payload?: TypingEvent }).payload;
        if (!data?.userId) return;
        // Snapshot: a listener that releases mid-dispatch must not skip peers.
        for (const fn of [...listeners]) fn(data);
      });
    entry = { channel, listeners, refCount: 0 };
    typingChannels.set(conversationId, entry);
    channel.subscribe();
  }
  entry.listeners.add(listener);
  entry.refCount += 1;
}

export function releaseTypingChannel(
  conversationId: string,
  listener: (event: TypingEvent) => void,
): void {
  const entry = typingChannels.get(conversationId);
  if (!entry) return;
  entry.listeners.delete(listener);
  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    typingChannels.delete(conversationId);
    void supabase.removeChannel(entry.channel);
  }
}

/**
 * Broadcast a "typing" ping (or an explicit typing:false stop) on the
 * conversation's shared stable-topic channel.
 */
export function sendTypingBroadcast(conversationId: string, userId: string, typing: boolean): void {
  const entry = typingChannels.get(conversationId);
  if (!entry) return;
  void entry.channel.send({ type: "broadcast", event: "typing", payload: { userId, typing } });
}
