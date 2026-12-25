// Animacja wejścia ramki (widget, kolumna, sekcja) z zakładki „Zaawansowane".
import type { CSSProperties, RefObject } from "react";
import { useInView } from "@/hooks/use-in-view";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import type { AdvancedSettings } from "@/lib/builder/types";
import { EASING_MAP, MOTION_FINAL, MOTION_INITIAL } from "./motion";

export function useEnterMotion<T extends HTMLElement>(
  advanced: AdvancedSettings | undefined,
  /** Część elementu, która musi wejść w ekran; bardzo wysoka sekcja nie pokaże 10%. */
  threshold?: number,
): { ref: RefObject<T | null>; style: CSSProperties | undefined } {
  // prefers-reduced-motion disables enter animations entirely (final state
  // renders immediately). The hook returns false during SSR + first client
  // render, so hydration stays byte-identical and the flip happens one commit
  // after mount - before the IntersectionObserver would have fired anyway.
  const animation = advanced?.animation;
  const wanted = !!animation && animation !== "none";
  const reducedMotion = usePrefersReducedMotion(wanted);
  const preset = wanted && !reducedMotion ? MOTION_INITIAL[animation] : undefined;
  const { ref, inView } = useInView<T>({
    enabled: !!preset,
    once: advanced?.animationOnce !== false,
    threshold,
  });
  if (!preset) return { ref, style: undefined };

  const duration = advanced?.animationDuration ?? 600;
  const delay = advanced?.animationDelay ?? 0;
  const ease = EASING_MAP[advanced?.animationEasing ?? "ease-out"] ?? "ease-out";
  // Narrow transition/will-change to the properties this preset actually
  // animates - a plain fade must not force filter/clip-path compositing
  // layers on every widget, and will-change is released once revealed.
  const initial = preset(advanced?.animationDistance ?? 24);
  const props = ["opacity"];
  if ("transform" in initial) props.push("transform");
  if ("filter" in initial) props.push("filter");
  if ("clipPath" in initial) props.push("clip-path");
  return {
    ref,
    style: {
      ...(inView ? MOTION_FINAL : initial),
      transition: props.map((p) => `${p} ${duration}ms ${ease} ${delay}ms`).join(", "),
      willChange: inView ? undefined : props.join(", "),
    },
  };
}
