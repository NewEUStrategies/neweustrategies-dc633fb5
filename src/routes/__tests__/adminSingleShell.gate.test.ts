// @vitest-environment node
//
// Bramka: powłokę panelu montuje WYŁĄCZNIE layout `/admin` (`src/routes/admin.tsx`).
//
// PO CO. Ekran, który sam owijał się w `<AdminShell>`, dostawał powłokę w powłoce:
// dwa `main#main-content`, podwójne marginesy, podwójne zapytania i pływający
// przełącznik PL/EN na przycisku „Utwórz". Testy ekranów tego nie widziały, bo
// atrapowały powłokę - tak działały Newsletter, Reklamy, Personalizacja, Układy
// wpisów i Monitor linków.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

function filesRenderingShell(): string[] {
  const files = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "src/routes", "src/components"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  )
    .split("\n")
    .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"));
  return files.filter((file) => {
    let source: string;
    try {
      source = readFileSync(resolve(ROOT, file), "utf8");
    } catch {
      return false; // plik usunięty w drzewie roboczym, jeszcze w indeksie
    }
    // Komentarze opisują tę regułę i wolno im wymieniać element z nazwy.
    const code = source.replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    return /<AdminShell[\s>]/.test(code);
  });
}

describe("powłoka panelu", () => {
  it("ma JEDNO miejsce montażu: layout `/admin`", () => {
    expect(filesRenderingShell()).toEqual(["src/routes/admin.tsx"]);
  });
});
