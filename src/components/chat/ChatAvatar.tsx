// Atom: avatar with presence dot for chat surfaces.
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useFaceAwarePosition } from "@/hooks/useFaceAwarePosition";
import { PresenceDot } from "./PresenceDot";
import { Link } from "@tanstack/react-router";

export interface ChatAvatarProps {
  name: string;
  avatarUrl?: string | null;
  online?: boolean;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
  /** Optional TanStack route target. When provided the avatar is wrapped in a clickable link. */
  to?: string;
}

const SIZES: Record<NonNullable<ChatAvatarProps["size"]>, string> = {
  xs: "h-5 w-5 text-[9px]",
  sm: "h-8 w-8 text-[11px]",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-base",
};

export function ChatAvatar({
  name,
  avatarUrl,
  online = false,
  size = "md",
  className,
  to,
}: ChatAvatarProps) {
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  // Face-aware crop: detects the face when the browser supports FaceDetector,
  // otherwise falls back to portrait-friendly upper-center (50% 30%).
  const objectPosition = useFaceAwarePosition(avatarUrl);
  const avatar = (
    <span className={cn("relative inline-block shrink-0", className)}>
      {/* Product spec: user profile pictures use a 6px corner radius. */}
      <Avatar
        className={cn(SIZES[size], "rounded-[6px]", to && "transition-opacity hover:opacity-80")}
      >
        {avatarUrl ? (
          <AvatarImage
            src={avatarUrl}
            alt=""
            className="rounded-[6px] object-cover"
            style={{ objectPosition }}
          />
        ) : null}
        {/* Nazwa stoi zawsze obok, więc czytnik nie musi czytać samej litery. */}
        <AvatarFallback aria-hidden className="rounded-[6px] font-medium">
          {initial}
        </AvatarFallback>
      </Avatar>
      <PresenceDot online={online} className="absolute -bottom-0.5 -right-0.5" />
    </span>
  );
  if (!to) return avatar;
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      aria-label={name}
    >
      {avatar}
    </Link>
  );
}
