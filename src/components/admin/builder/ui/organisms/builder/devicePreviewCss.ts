// Podgląd telefonu i tabletu w kanwie: reguły i jednostki zależne od okna.
//
// Kanwa stoi w tym samym dokumencie co panel, więc `@media`, `vw` i `rem` pytają
// o okno panelu, a nie o ramkę podglądu. Podgląd telefonu pokazywał przez to
// układ z komputera: dwie kolumny zamiast jednej, większe nagłówki, ukryte
// legendy. Ten moduł raz uzupełnia arkusze w pamięci przeglądarki: reguła,
// której na urządzeniu nie ma, omija ramkę, a brakująca dostaje w ramce kopię.
// Poza ramką z atrybutem `data-preview-device` nic się nie zmienia, bo dopisek
// w `:where()` nie ma wagi, a kolejność reguł zostaje.
//
// Nie obejmuje `vh` ani `rem` i `vw` wpisanych w atrybucie `style`; tam zamiast
// `1vw` pisze się `var(--vw, 1vw)`.

export const PREVIEW_WIDTHS = { mobile: 390, tablet: 820 } as const;
export type PreviewDevice = keyof typeof PREVIEW_WIDTHS;

const DEVICES = Object.keys(PREVIEW_WIDTHS) as PreviewDevice[];
const ATTR = "data-preview-device";
/** `rem` w `@media` i na stronie poniżej 1024 px (większe okno ma płynny rozmiar). */
const REM_PX = 16;
const TRUE_FEATURE = "(min-width: 0px)";
const FALSE_FEATURE = "(max-width: 0px)";

const WIDTH_FEATURE = /\([^()]*\bwidth\b[^()]*\)/g;
const LENGTH = String.raw`(-?[\d.]+)(px|rem|em)`;
const PLAIN = new RegExp(String.raw`^\((min-|max-)?width:${LENGTH}\)$`);
const RANGE = new RegExp(String.raw`^\((?:${LENGTH}(<=?|>=?))?width(?:(<=?|>=?)${LENGTH})?\)$`);
const WINDOW_UNIT = /(?<![\w.-])(-?(?:\d+\.?\d*|\.\d+))(rem|[sld]?vw)\b/g;

const toPx = (value: string, unit: string) => Number(value) * (unit === "px" ? 1 : REM_PX);

function compare(left: number, operator: string, right: number): boolean {
  if (operator === "<") return left < right;
  if (operator === "<=") return left <= right;
  if (operator === ">") return left > right;
  return left >= right;
}

/** Czy warunek szerokości jest spełniony przy oknie `width` px. `null` = nieznany zapis. */
function widthFeatureMatches(feature: string, width: number): boolean | null {
  const text = feature.replace(/\s+/g, "").toLowerCase();
  const plain = PLAIN.exec(text);
  if (plain) {
    const limit = toPx(plain[2], plain[3]);
    if (plain[1] === "min-") return width >= limit;
    return plain[1] === "max-" ? width <= limit : width === limit;
  }
  const range = RANGE.exec(text);
  if (!range || !(range[3] || range[4])) return null;
  return (
    (!range[3] || compare(toPx(range[1], range[2]), range[3], width)) &&
    (!range[4] || compare(width, range[4], toPx(range[5], range[6])))
  );
}

/**
 * Warunek `@media` z szerokością policzoną dla `width` px. Pozostałe części
 * (druk, dotyk, ruch) zostają dla przeglądarki. `null` = nie zależy od szerokości
 * albo zapisu nie da się bezpiecznie policzyć.
 */
export function conditionForWidth(condition: string, width: number): string | null {
  let known = true;
  let found = false;
  const result = condition.replace(WIDTH_FEATURE, (feature) => {
    if (/device-width/.test(feature)) return feature;
    found = true;
    const matches = widthFeatureMatches(feature, width);
    if (matches === null) known = false;
    return matches ? TRUE_FEATURE : FALSE_FEATURE;
  });
  return found && known ? result : null;
}

const usesWindowUnits = (css: string) => css.search(WINDOW_UNIT) >= 0;

/** `rem` i `vw` przeliczone na piksele okna o szerokości `width`. */
export function windowUnitsToPx(css: string, width: number): string {
  return css.replace(WINDOW_UNIT, (_, value: string, unit: string) => {
    const px = Number(value) * (unit === "rem" ? REM_PX : width / 100);
    return `${Number(px.toFixed(4))}px`;
  });
}

/** Dzieli na najwyższym poziomie: poza nawiasami i cudzysłowami. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\\") index += 1;
    else if (quote) quote = char === quote ? "" : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (depth === 0 && text.startsWith(separator, index)) {
      parts.push(text.slice(start, index));
      start = index + separator.length;
      index = start - 1;
    }
  }
  return [...parts, text.slice(start)].map((part) => part.trim()).filter(Boolean);
}

/** Dokleja `suffix` do elementu, który wskazuje każdy selektor z listy. */
export function appendToSelectors(list: string, suffix: string): string {
  return splitTopLevel(list, ",")
    .map((selector) => {
      // Za pseudoelementem (`::before`) dopisek nie może już stać.
      const [element, ...pseudo] = splitTopLevel(selector, "::");
      return [`${element}${suffix}`, ...pseudo].join("::");
    })
    .join(", ");
}

const frame = (devices: readonly PreviewDevice[]) =>
  devices.length === DEVICES.length
    ? `[${ATTR}]`
    : devices.map((device) => `[${ATTR}="${device}"]`).join(", ");
const inFrame = (devices: readonly PreviewDevice[]) => `:where(${frame(devices)} *)`;
const outsideFrame = (devices: readonly PreviewDevice[]) => `:where(:not(${frame(devices)} *))`;

/**
 * Deklaracje w pikselach dla ramek podglądu `devices`; osobna reguła na
 * urządzenie tylko wtedy, gdy wartość zależy od jego szerokości.
 */
function inPixels(
  lines: readonly string[],
  devices: readonly PreviewDevice[],
  selector: (devices: readonly PreviewDevice[]) => string,
): string[] {
  const css = lines.join("; ");
  const perDevice = windowUnitsToPx(css, 1) !== windowUnitsToPx(css, 2);
  const groups = perDevice ? devices.map((device) => [device]) : [devices];
  return groups.map(
    (group) => `${selector(group)} { ${windowUnitsToPx(css, PREVIEW_WIDTHS[group[0]])} }`,
  );
}

type RuleParent = CSSStyleSheet | CSSGroupingRule | CSSStyleRule;

const isStyleRule = (rule: CSSRule): rule is CSSStyleRule => "selectorText" in rule;
const isMediaRule = (rule: CSSRule): rule is CSSMediaRule => "media" in rule && "cssRules" in rule;
const hasRules = (rule: CSSRule): rule is CSSGroupingRule => "cssRules" in rule;
const isRoot = (rule: CSSStyleRule) =>
  splitTopLevel(rule.selectorText, ",").some((selector) => /^(:root|html)$/.test(selector));

const declarations = (style: CSSStyleDeclaration) => splitTopLevel(style.cssText, ";");
const variableName = (declaration: string) => declaration.slice(0, declaration.indexOf(":")).trim();
const variables = (rule: CSSStyleRule) =>
  declarations(rule.style).filter((declaration) => declaration.startsWith("--"));

/** Zmienne ustawiane na `:root` poza regułami zależnymi od szerokości. */
function collectRootVariables(parent: RuleParent, into: Map<string, string>): void {
  for (const rule of Array.from(parent.cssRules)) {
    if (isMediaRule(rule)) continue;
    if (isStyleRule(rule)) {
      if (!isRoot(rule)) continue;
      for (const variable of variables(rule)) into.set(variableName(variable), variable);
    } else if (hasRules(rule)) collectRootVariables(rule, into);
  }
}

/** Zmienne policzone z `rem` lub `vw`, także pośrednio przez inne zmienne. */
function windowVariables(all: ReadonlyMap<string, string>): string[] {
  const found = new Set<string>();
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const [name, declaration] of all) {
      const used = declaration.match(/var\(\s*(--[\w-]+)/g) ?? [];
      const depends = used.some((use) => found.has(use.slice(use.indexOf("--"))));
      if (depends || usesWindowUnits(declaration)) found.add(name);
    }
  }
  return [...found].map((name) => all.get(name) ?? "");
}

/** Zmienia selektory reguł wewnątrz `group`, także zagnieżdżonych w stylu. */
function scopeRules(group: CSSGroupingRule, suffix: string, nested: boolean): void {
  for (let index = group.cssRules.length - 1; index >= 0; index -= 1) {
    const rule = group.cssRules[index];
    if (isStyleRule(rule)) rule.selectorText = appendToSelectors(rule.selectorText, suffix);
    else if (hasRules(rule)) scopeRules(rule, suffix, nested);
    else if (nested && "style" in rule) {
      // Deklaracje wprost w zagnieżdżonym `@media` nie mają selektora.
      const { cssText } = (rule as CSSRule & { style: CSSStyleDeclaration }).style;
      group.deleteRule(index);
      group.insertRule(`&${suffix} { ${cssText} }`, index);
    }
  }
}

type Matches = (condition: string) => boolean;

/** Reguła `@media` w ramkach podglądu. Zwraca liczbę dodanych reguł. */
function adaptMediaRule(
  parent: RuleParent,
  index: number,
  nested: boolean,
  matches: Matches,
  rootVariables: ReadonlyMap<string, string>,
): number {
  const rule = parent.cssRules[index] as CSSMediaRule;
  const condition = rule.media.mediaText;
  const on = new Map<string, PreviewDevice[]>();
  const off: PreviewDevice[] = [];
  for (const device of DEVICES) {
    const text = conditionForWidth(condition, PREVIEW_WIDTHS[device]);
    if (text === null) return 0;
    if (matches(text)) on.set(text, [...(on.get(text) ?? []), device]);
    else off.push(device);
  }
  const root = nested ? [] : Array.from(rule.cssRules).filter(isStyleRule).filter(isRoot);
  const changed = root.flatMap(variables);
  const source = rule.cssText;
  let added = 0;
  const insert = (text: string) => {
    added += 1;
    parent.insertRule(text, index + added);
    return parent.cssRules[index + added];
  };
  if (off.length > 0 && changed.length > 0) {
    // Zmienna z reguły, której na urządzeniu nie ma, wraca do zwykłej wartości.
    const usual = changed.map((variable) => {
      const name = variableName(variable);
      return rootVariables.get(name) ?? `${name}: initial`;
    });
    for (const text of inPixels(usual, off, frame)) insert(text);
  }
  if (!matches(condition)) {
    for (const [text, devices] of on) {
      const copy = insert(source) as CSSMediaRule;
      copy.media.mediaText = text;
      scopeRules(copy, inFrame(devices), nested);
      if (changed.length > 0) for (const line of inPixels(changed, devices, frame)) insert(line);
    }
  }
  if (off.length > 0) scopeRules(rule, outsideFrame(off), nested);
  return added;
}

function adaptMedia(
  parent: RuleParent,
  nested: boolean,
  matches: Matches,
  rootVariables: ReadonlyMap<string, string>,
): void {
  for (let index = 0; index < parent.cssRules.length; index += 1) {
    const rule = parent.cssRules[index];
    if (isMediaRule(rule) && conditionForWidth(rule.media.mediaText, 0) !== null) {
      index += adaptMediaRule(parent, index, nested, matches, rootVariables);
    } else if (isStyleRule(rule)) {
      if (rule.cssRules?.length) adaptMedia(rule, true, matches, rootVariables);
    } else if (hasRules(rule)) adaptMedia(rule, nested, matches, rootVariables);
  }
}

function adaptUnits(parent: RuleParent): void {
  for (let index = 0; index < parent.cssRules.length; index += 1) {
    const rule = parent.cssRules[index];
    if (isStyleRule(rule)) {
      const lines = isRoot(rule) ? [] : declarations(rule.style).filter(usesWindowUnits);
      const nested = Boolean(rule.cssRules?.length);
      if (nested) adaptUnits(rule);
      if (lines.length === 0) continue;
      const selector = nested ? "&" : rule.selectorText;
      const copies = inPixels(lines, DEVICES, (devices) =>
        appendToSelectors(selector, inFrame(devices)),
      );
      // Kopia stoi tuż za własnymi deklaracjami reguły, przed jej zagnieżdżeniami.
      if (nested) for (const copy of copies.reverse()) rule.insertRule(copy, 0);
      else for (const copy of copies) parent.insertRule(copy, (index += 1));
    } else if (hasRules(rule)) adaptUnits(rule);
  }
}

const adapted = new WeakSet<CSSStyleSheet>();

function readable(sheet: CSSStyleSheet): boolean {
  try {
    return sheet.cssRules !== null;
  } catch {
    return false; // arkusz z innej domeny
  }
}

/** Uzupełnia arkusze dokumentu, każdy raz. Bezpieczne do wielokrotnego wołania. */
export function adaptStyleSheets(document: Document = window.document): void {
  const sheets = Array.from(document.styleSheets).filter(readable);
  const fresh = sheets.filter((sheet) => !adapted.has(sheet));
  if (fresh.length === 0) return;
  const rootVariables = new Map<string, string>();
  for (const sheet of sheets) collectRootVariables(sheet, rootVariables);
  const matches: Matches = (condition) => window.matchMedia(condition).matches;
  for (const sheet of fresh) {
    adapted.add(sheet);
    const own = new Map<string, string>();
    collectRootVariables(sheet, own);
    adaptMedia(sheet, false, matches, rootVariables);
    adaptUnits(sheet);
    const lines = windowVariables(rootVariables).filter((line) => own.has(variableName(line)));
    if (lines.length === 0) continue;
    lines.push("--vw: 1vw"); // dla `var(--vw, 1vw)` w atrybucie `style`
    // `:where()` = bez wagi, więc wygrywają zmienne z reguł dla telefonu.
    for (const text of inPixels(lines, DEVICES, (devices) => `:where(${frame(devices)})`)) {
      sheet.insertRule(text, sheet.cssRules.length);
    }
  }
}
