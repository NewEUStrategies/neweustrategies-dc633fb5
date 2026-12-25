// Czy na ekranie dotykowym trwa pisanie. Klawiatura zabiera wtedy pół ekranu,
// więc pływające dodatki ustępują miejsca polu.
import { useSyncExternalStore } from "react";

const TYPED_INPUT =
  'textarea, [contenteditable=""], [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"])';

const EVENTS = ["focusin", "focusout"] as const;

function subscribe(notify: () => void): () => void {
  for (const name of EVENTS) document.addEventListener(name, notify);
  return () => {
    for (const name of EVENTS) document.removeEventListener(name, notify);
  };
}

function typingOnTouchScreen(): boolean {
  return (
    (window.matchMedia?.("(pointer: coarse)").matches ?? false) &&
    (document.activeElement?.matches(TYPED_INPUT) ?? false)
  );
}

export function useTypingOnTouchScreen(): boolean {
  return useSyncExternalStore(subscribe, typingOnTouchScreen, () => false);
}
