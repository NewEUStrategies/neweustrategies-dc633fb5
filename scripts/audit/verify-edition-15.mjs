/**
 * Weryfikacja liczb i stanów wydania 15 audytu (rozdział 19) wobec drzew, które to wydanie zmierzyło.
 *
 * PO CO TO ISTNIEJE. Rozdział 19 opisuje drzewo `ec7a1781e` (scalenie PR #566) i zmianę od wydania 14
 * (`346012635`). Skrypt czyta oba drzewa z obiektów gita, liczy skalę od nowa, sprawdza cytaty, które
 * stoją za najważniejszymi defektami, i pilnuje, żeby dokument podawał te same liczby co dane
 * w `docs/audyt-ed15/`.
 *
 *   bun scripts/audit/verify-edition-15.mjs
 *
 * CZEGO NIE POWTARZA. Pokrycia (wymaga pełnego przebiegu testów), stanu GitHub Actions, DNS bazy
 * i strony produkcyjnej (wymagają sieci). Dla nich sprawdza tylko zgodność dokumentu z danymi.
 *
 * Kod wyjścia 1, gdy którakolwiek asercja jest czerwona; 2, gdy brakuje commita.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DANE = `${ROOT}/docs/audyt-ed15`;
const DOC = `${ROOT}/docs/AUDYT_POKRYCIA_TESTAMI_MODULY_FUNKCJE_2026-08-18.md`;
const POMIAR = "ec7a1781e";
const ODNIESIENIE = "346012635";

const git = (args, opcje = {}) => {
  const r = spawnSync("git", args, { cwd: ROOT, maxBuffer: 1 << 30, ...opcje });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${String(r.stderr).trim()}`);
  return r.stdout;
};
for (const rewizja of [POMIAR, ODNIESIENIE]) {
  if (spawnSync("git", ["cat-file", "-e", `${rewizja}^{commit}`], { cwd: ROOT }).status !== 0) {
    console.error(`Brak commita ${rewizja} w tym klonie - pobierz historię i uruchom ponownie.`);
    process.exit(2);
  }
}

/* --- drzewo z obiektów gita --- */
const drzewo = (rewizja) => {
  const obiekty = new Map();
  for (const rekord of git(["ls-tree", "-r", "-z", "--full-tree", rewizja], {
    encoding: "utf8",
  }).split("\0")) {
    const tab = rekord.indexOf("\t");
    if (tab < 0) continue;
    const [, typ, obiekt] = rekord.slice(0, tab).split(" ");
    if (typ === "blob") obiekty.set(rekord.slice(tab + 1), obiekt);
  }
  const tresci = new Map();
  const wczytaj = (sciezki) => {
    const brak = sciezki.filter((p) => obiekty.has(p) && !tresci.has(p));
    for (let i = 0; i < brak.length; i += 2000) {
      const partia = brak.slice(i, i + 2000);
      const wyjscie = git(["cat-file", "--batch"], {
        input: `${partia.map((p) => obiekty.get(p)).join("\n")}\n`,
      });
      let o = 0;
      for (const p of partia) {
        const nl = wyjscie.indexOf(10, o);
        const rozmiar = Number(wyjscie.toString("latin1", o, nl).split(" ")[2]);
        tresci.set(p, wyjscie.toString("utf8", nl + 1, nl + 1 + rozmiar));
        o = nl + 1 + rozmiar + 1;
      }
    }
  };
  const czytaj = (p) => {
    wczytaj([p]);
    if (!tresci.has(p)) throw new Error(`${rewizja}: brak pliku ${p}`);
    return tresci.get(p);
  };
  return { pliki: [...obiekty.keys()], ma: (p) => obiekty.has(p), wczytaj, czytaj };
};
const T = drzewo(POMIAR);
const E14 = drzewo(ODNIESIENIE);

/* --- asercje --- */
let zielone = 0;
const czerwone = [];
const assert = (warunek, opis) => (warunek ? zielone++ : czerwone.push(opis));
const rowne = (jest, ma, opis) => assert(jest === ma, `${opis}: jest ${jest}, powinno być ${ma}`);
const dane = (n) => JSON.parse(fs.readFileSync(`${DANE}/${n}.json`, "utf8"));
const norm = (s) => String(s).replace(/ /g, " ").replace(/[*\\]/g, "").replace(/\s+/g, " ");
const surowy = fs.readFileSync(DOC, "utf8");
const od = surowy.indexOf("\n## 19. WYDANIE 15");
assert(od > 0, "dokument: brak rozdziału 19");
const nastepny = surowy.indexOf("\n## 20. ", od);
const rozdzial = norm(surowy.slice(od, nastepny < 0 ? undefined : nastepny));
const wDokumencie = (f) => assert(rozdzial.includes(norm(f)), `rozdział 19 nie zawiera: ${f}`);
const pl = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const proc = (n, d = 2) => `${n.toFixed(d).replace(".", ",")}%`;

/* --- 1. skala obu drzew liczona od nowa --- */
const jestTestem = (f) => /(^|\/)__tests__\/|\.test\.|\.spec\./.test(f);
const jestZrodlem = (f) =>
  f.startsWith("src/") && /\.(ts|tsx|js|jsx|mjs)$/.test(f) && !/\.d\.ts$/.test(f);
const wiersze = (t) => t.split("\n").length - (t.endsWith("\n") ? 1 : 0);
const wKatalogu = (D, kat, rx) =>
  D.pliki.filter((f) => f.startsWith(kat) && !f.slice(kat.length).includes("/") && rx.test(f))
    .length;
const skala = (D) => {
  const src = D.pliki.filter(jestZrodlem);
  D.wczytaj(src);
  const m = {
    prodFiles: 0,
    prodLines: 0,
    testFiles: 0,
    testLines: 0,
    cases: 0,
    expects: 0,
    routes: 0,
    uiComponents: 0,
  };
  for (const f of src) {
    const t = D.czytaj(f);
    if (jestTestem(f)) {
      m.testFiles++;
      m.testLines += wiersze(t);
      m.cases += (t.match(/^\s*(it|test)(\.\w+)*\s*\(/gm) ?? []).length;
      m.expects += (t.match(/\bexpect\s*[.(]/g) ?? []).length;
    } else {
      m.prodFiles++;
      m.prodLines += wiersze(t);
      if (f.startsWith("src/routes/") && !f.endsWith("routeTree.gen.ts")) m.routes++;
      if (/^src\/components\/ui\/[^/]+\.tsx$/.test(f)) m.uiComponents++;
    }
  }
  const skrypty = Object.keys(JSON.parse(D.czytaj("package.json")).scripts ?? {});
  m.scripts = skrypty.length;
  m.checkScripts = skrypty.filter((s) => s.startsWith("check:")).length;
  m.migrationsSupabase = wKatalogu(D, "supabase/migrations/", /\.sql$/);
  m.migrationsDrizzle = wKatalogu(D, "drizzle/migrations/", /\.sql$/);
  m.pgtapFiles = wKatalogu(D, "supabase/tests/", /\.sql$/);
  m.workflows = wKatalogu(D, ".github/workflows/", /\.ya?ml$/);
  m.docs = wKatalogu(D, "docs/", /\.md$/);
  m.gateTests = src.filter((f) => /\.gate\.test\.(ts|tsx)$/.test(f)).length;
  m.ciModules = wKatalogu(D, "src/lib/ci/", /\.ts$/);
  return m;
};
const metryki = dane("metryki15");
for (const [nazwa, D] of [
  ["teraz", T],
  ["ed14", E14],
])
  for (const [k, v] of Object.entries(skala(D))) rowne(v, metryki[nazwa][k], `skala ${nazwa}.${k}`);
for (const k of ["prodFiles", "prodLines", "testFiles", "cases", "expects"])
  wDokumencie(`${pl(metryki.ed14[k])} | ${pl(metryki.teraz[k])}`);

/* --- 2. baza: polityki RLS i asercje pgTAP bibliotekami repozytorium --- */
const bib = (p) => import(pathToFileURL(`${ROOT}/${p}`).href);
const { analyzePgTapFile } = await bib("src/lib/ci/pgTapPlan.ts");
const { extractLatestPolicies } = await bib("src/lib/ci/rlsPolicies.ts");
const { stripSqlComments } = await bib("scripts/lib/sqlMigrations.ts");
const migracje = T.pliki.filter((f) => /^supabase\/migrations\/[^/]+\.sql$/.test(f)).sort();
const testyBazy = T.pliki.filter((f) => /^supabase\/tests\/[^/]+\.sql$/.test(f));
T.wczytaj([...migracje, ...testyBazy]);
const polityki = extractLatestPolicies(
  migracje.map((f) => ({ file: path.basename(f), sql: stripSqlComments(T.czytaj(f)) })),
);
const tabele = new Set([...polityki.values()].map((p) => p.table)).size;
const asercje = testyBazy.reduce(
  (s, f) => s + analyzePgTapFile(path.basename(f), T.czytaj(f)).counted,
  0,
);
wDokumencie(`${polityki.size} / ${tabele}`);
wDokumencie(pl(asercje));

/* --- 3. defekty: dane są kompletne, a dokument podaje te same liczby --- */
const defekty = dane("defekty15");
const nowe = defekty.filter((d) => d.nowy);
const stare = defekty.filter((d) => !d.nowy);
const ile = (lista, pole, wartosc) => lista.filter((d) => d[pole] === wartosc).length;
rowne(new Set(defekty.map((d) => d.id)).size, defekty.length, "defekty: unikalne identyfikatory");
rowne(stare.length, 390, "rejestr: liczba pozycji");
wDokumencie(
  `Nowych defektów jest ${nowe.length}: ${ile(nowe, "w", "krytyczny")} krytyczny, ${ile(nowe, "w", "wysoki")} wysokich, ${ile(nowe, "w", "sredni")} średnich, ${ile(nowe, "w", "niski")} niskich`,
);
wDokumencie(
  `Razem | ${["naprawiony", "czesciowo", "otwarty", "nieaktualny"].map((s) => ile(stare, "stan", s)).join(" | ")}`,
);
for (const d of defekty) {
  assert(d.dowod && d.t, `${d.id}: brak tytułu albo dowodu`);
  if (d.nowy) {
    assert(d.skutek && d.naprawa, `${d.id}: nowy defekt bez skutku albo naprawy`);
    assert(rozdzial.includes(d.id), `${d.id}: nowego defektu nie ma w rozdziale`);
    assert(!d.f || T.ma(d.f), `${d.id}: nie ma pliku ${d.f}`);
  }
}
const synchronizacja = dane("synchronizacja15");
const SY = (s) => ile(synchronizacja, "stan", s);
wDokumencie(
  `${synchronizacja.length} miejsc styku: rozjazd ${SY("rozjazd")}, krok ręczny ${SY("krok ręczny")}, brak mechanizmu ${SY("brak mechanizmu")}, działa ${SY("działa")}`,
);

/* --- 4. cytaty z kodu za najważniejszymi defektami --- */
const SQL = "supabase/migrations";
const CYTATY = [
  ["N15-B-1", "roadmap.md", "hostowana baza wstrzymana (brak kredytow Cloud)"],
  ["N15-11-1", `${SQL}/20261020162000_newsletter_sunset_retention.sql`, "last_human_open_at"],
  ["N15-11-2", "src/lib/newsletter-campaigns.functions.ts", "allPending.slice(0, maxEmails)"],
  ["N15-11-3", "src/lib/newsletter-campaigns.functions.ts", "error: subsErr } = await q;"],
  ["N15-13-1", "src/utils/payments.functions.ts", "z.number().int().min(1).max(500)"],
  ["N15-15-1", "docs/NAPRAWA_PROFILES_DISCOVERABLE_0001_2026-10-25.md", "Ponowne pytanie"],
  [
    "N15-18-1",
    `${SQL}/20261012180900_marketing_consent_unsubscribe_contact_crm_staff.sql`,
    "PERFORM public.crm_upsert_lead(",
  ],
  [
    "N15-18-2",
    `${SQL}/20260722080948_7dc684cd-0761-4c1c-90a6-91dd2e940438.sql`,
    "split_part(COALESCE(s.display_name, ''), ' ', 1)",
  ],
  ["N15-19-1", "src/components/legal/LegalTermsGate.tsx", "recordNoticeDisplayedSafely(versionId)"],
  ["N15-20-1", "src/lib/mcp/index.ts", "requireOAuthClientClaim: true"],
  ["N15-5-1", "src/lib/errorCopy.ts", "Strona jest w przebudowie"],
  [
    "N15-B-2",
    `${SQL}/20261222170300_search_autosuggest_public_presence.sql`,
    "FROM public.member_organizations mo",
  ],
  ["N15-H-1", `${SQL}/20261020140100_journeys_engine.sql`, "OR v_next IS NULL THEN"],
  ["N15-H-2", `${SQL}/20261020140300_journeys_admin_rpc.sql`, "COALESCE(p_category, d.category)"],
];
for (const [id, plik, cytat] of CYTATY) {
  assert(
    norm(T.czytaj(plik)).includes(norm(cytat)),
    `${id}: w ${plik} nie ma już cytatu „${cytat}"`,
  );
  assert(
    defekty.some((d) => d.id === id && d.nowy),
    `${id}: brak w danych`,
  );
}
assert(
  !migracje.some((f) => /client_id/.test(T.czytaj(f))),
  "N15-20-1: migracje znają już client_id - baza może rozróżniać tokeny aplikacji",
);
assert(
  !/deleted_at IS NULL/.test(
    T.czytaj(`${SQL}/20261222170300_search_autosuggest_public_presence.sql`)
      .split("pg.status = 'published'")[1]
      ?.slice(0, 160) ?? "",
  ),
  "N15-B-2: podpowiedzi stron mają już filtr usuniętych",
);

/* --- 5. pokrycie: dokument i dane mówią to samo --- */
const suma = dane("suma15");
for (const [k, b, c] of [
  ["lin", "L", "Lc"],
  ["gal", "B", "Bc"],
  ["fun", "F", "Fc"],
  ["ins", "S", "Sc"],
]) {
  rowne(Math.round((1e4 * suma.T[c]) / suma.T[b]) / 100, suma[k], `pokrycie ${k}`);
  wDokumencie(`${pl(suma.T[c])} / ${pl(suma.T[b])} | ${proc(suma[k])}`);
}
const moduly = dane("moduly15").filter((m) => !["DB", "CI"].includes(m.k));
rowne(
  moduly.reduce((s, m) => s + m.pliki, 0),
  metryki.teraz.prodFiles,
  "moduły: suma plików",
);
for (const m of moduly) wDokumencie(`| ${m.nazwa} | ${pl(m.pliki)} | ${pl(m.wiersze)} |`);
assert(
  !/[–—]/.test(surowy.slice(od, nastepny < 0 ? undefined : nastepny)),
  "długa pauza w rozdziale 19",
);

console.log(`Wydanie 15: ${zielone} asercji zielonych, ${czerwone.length} czerwonych`);
for (const c of czerwone) console.log(`  - ${c}`);
process.exit(czerwone.length ? 1 : 0);
