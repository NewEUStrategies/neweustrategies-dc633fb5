// Link w polu tekstu kreatora (kanwa i panel opcji): to samo okno, co w CMS
// Gutenberg, zamiast okna przeglądarki, które nie zna adresu edytowanego linku.
import type { TFunction } from "i18next";
import { promptDialog } from "@/lib/appDialogs";
import { linkHref } from "@/lib/content/linkAddress";

/** Zaznaczenie w znakach tekstu: przetrwa zapis pola, który odtwarza jego HTML. */
interface TextSpan {
  start: number;
  end: number;
}

function spanOf(field: HTMLElement, range: Range): TextSpan {
  const before = document.createRange();
  before.selectNodeContents(field);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return { start, end: start + range.toString().length };
}

function rangeOf(field: HTMLElement, { start, end }: TextSpan): Range {
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  const texts = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let started = false;
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const length = node.nodeValue?.length ?? 0;
    // Początek zaznaczenia należy do słowa za nim, więc granica węzłów
    // (np. koniec pogrubienia) wypada w następnym.
    if (!started && (start < offset + length || (start === end && start === offset + length))) {
      range.setStart(node, start - offset);
      started = true;
    }
    if (started && end <= offset + length) {
      range.setEnd(node, end - offset);
      break;
    }
    offset += length;
  }
  return range;
}

/**
 * Pyta o adres i wstawia link w zaznaczony tekst; pusty adres zdejmuje link.
 * Kursor w istniejącym linku zmienia cały link, a w zwykłym tekście wstawia sam
 * adres. Zwraca `true`, gdy treść pola mogła się zmienić.
 */
export async function editFieldLink(field: HTMLElement, t: TFunction): Promise<boolean> {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0).cloneRange();
  if (!field.contains(range.commonAncestorContainer)) return false;
  const node = range.startContainer;
  const link = (node instanceof Element ? node : node.parentElement)?.closest("a");
  if (link && field.contains(link)) range.selectNodeContents(link);
  const span = spanOf(field, range);

  const typed = await promptDialog({
    title: t("builder.richHtmlField.link"),
    label: t("builder.richHtmlField.linkAddress"),
    defaultValue: link?.getAttribute("href") ?? "",
    confirmLabel: t("builder.richHtmlField.apply"),
  });
  if (typed === null || (!typed.trim() && !link)) return false;
  const href = linkHref(typed);
  if (typed.trim() && !href) return false;

  field.focus();
  selection.removeAllRanges();
  selection.addRange(rangeOf(field, span));
  if (!href) document.execCommand("unlink");
  else if (span.start === span.end) {
    const added = document.createElement("a");
    added.setAttribute("href", href);
    added.textContent = typed.trim();
    document.execCommand("insertHTML", false, added.outerHTML);
  } else document.execCommand("createLink", false, href);
  return true;
}
