import { preferredScrollBehavior } from "@/lib/a11y/reducedMotion";

/** Przewija do elementu, którego nie widać; widocznego nie rusza spod kursora. */
export function revealInView(node: HTMLElement): void {
  const { top, bottom, height } = node.getBoundingClientRect();
  if (bottom > 0 && top < window.innerHeight) return;
  // Element wyższy niż większość ekranu pokazujemy od początku.
  const block = height > window.innerHeight * 0.7 ? "start" : "center";
  node.scrollIntoView({ block, behavior: preferredScrollBehavior() });
}
