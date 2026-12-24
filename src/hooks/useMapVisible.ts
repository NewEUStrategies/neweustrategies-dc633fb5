import { useEffect, useState, type RefObject } from "react";

// Keep the frame, data table and legend in SSR. Start both the SVG module and
// the geometry slightly before the map scrolls into view, irrespective of animation.
export function useMapVisible(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled || visible) return;
    const node = ref.current;
    const rect = node?.getBoundingClientRect();
    const reveal = () => setVisible(true);
    if (
      !node ||
      !rect ||
      typeof IntersectionObserver === "undefined" ||
      (rect.top <= window.innerHeight + 350 && rect.bottom >= -350)
    ) {
      reveal();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) reveal();
      },
      { rootMargin: "350px 0px" },
    );
    observer.observe(node);
    window.addEventListener("beforeprint", reveal);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", reveal);
    };
  }, [enabled, visible, ref]);
  return enabled && visible;
}
