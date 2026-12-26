// @vitest-environment node
//
// STAN KONFIGURACJI OPERACYJNYCH WORKFLOW - wykonanie prawdziwych skryptów
// kroków (audyt ED14).
//
// JAKIE RYZYKO PILNUJE TEN PLIK.
//   1. `scheduler.yml` bez sekretów kończył KAŻDY przebieg zielono z ostrzeżeniem,
//      choć nie wykonał żadnego ticku. Teraz brak konfiguracji jest czerwony.
//   2. `billing-nightly.yml` padał na dwóch pierwszych kluczach; po ich dodaniu
//      padłby dopiero następnym razem, na trzech sekretach kroku weryfikacji.
//      Kontrola wstępna wypisuje komplet jednym błędem.
//   3. Harmonogram bez konfiguracji zużywa minuty i świeci na czerwono, niczego nie
//      robiąc - oba workflow uruchamia się ręcznie (decyzja właściciela, 2026-12-26).
//
// Skrypty `run: |` są wycinane z YAML i uruchamiane bashem tak jak na
// runnerze (`bash --noprofile --norc -eo pipefail`), z plikami
// GITHUB_OUTPUT i GITHUB_STEP_SUMMARY - test łapie zmianę zachowania kroku,
// nie formatowania.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const indentOf = (line: string): number => line.length - line.trimStart().length;

function stepLines(workflow: string, name: string): string[] {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  if (start < 0) throw new Error(`test: brak kroku „${name}"`);
  const base = indentOf(lines[start]!);
  const body = [lines[start]!];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== "" && indentOf(line) <= base) break;
    body.push(line);
  }
  return body;
}

/** Skrypt `run: |` kroku, bez wcięcia YAML. */
function runScript(workflow: string, name: string): string {
  const lines = stepLines(workflow, name);
  const runAt = lines.findIndex((line) => line.trim() === "run: |");
  if (runAt < 0) throw new Error(`test: krok „${name}" bez \`run: |\``);
  const runIndent = indentOf(lines[runAt]!);
  const body: string[] = [];
  for (const line of lines.slice(runAt + 1)) {
    if (line.trim() !== "" && indentOf(line) <= runIndent) break;
    body.push(line);
  }
  const strip = Math.min(...body.filter((line) => line.trim() !== "").map(indentOf));
  return body.map((line) => line.slice(strip)).join("\n");
}

interface StepRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly output: string;
  readonly summary: string;
}

function execute(script: string, env: Record<string, string>): StepRun {
  const dir = mkdtempSync(join(tmpdir(), "wf-step-"));
  const output = join(dir, "output");
  const summary = join(dir, "summary");
  writeFileSync(output, "");
  writeFileSync(summary, "");
  const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    env: {
      PATH: process.env.PATH ?? "",
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: summary,
      ...env,
    },
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout,
    output: readFileSync(output, "utf8"),
    summary: readFileSync(summary, "utf8"),
  };
}

describe.each(["scheduler.yml", "billing-nightly.yml"])("%s - tylko ręcznie", (name) => {
  it("nie ma harmonogramu ani innego wyzwalacza niż workflow_dispatch", () => {
    const workflow = readFileSync(`.github/workflows/${name}`, "utf8");
    const triggers = /\non:\n([\s\S]*?)\n(?=\S)/.exec(workflow)?.[1] ?? "";
    expect([...triggers.matchAll(/^ {2}(\w+):/gm)].map((match) => match[1])).toEqual([
      "workflow_dispatch",
    ]);
  });
});

describe("scheduler.yml - ręczny tick bez konfiguracji jest czerwony", () => {
  const workflow = readFileSync(".github/workflows/scheduler.yml", "utf8");
  const plan = runScript(workflow, "Ustal zakres ticku");
  const configCheck = runScript(workflow, "Sprawdź konfigurację");
  const complete = {
    ENDPOINT: "/api/public/community-cron",
    BASE_URL: "https://example.test",
    HAS_COMMUNITY_SECRET: "true",
    HAS_BILLING_SECRET: "true",
  };

  it("zakres `billing` idzie do billing-cron, pozostałe do community-cron", () => {
    expect(execute(plan, { INPUT_JOB: "billing", INPUT_TICKS: "1" }).output).toBe(
      "job=all\nticks=1\nendpoint=/api/public/billing-cron\n",
    );
    expect(execute(plan, { INPUT_JOB: "push", INPUT_TICKS: "3" }).output).toBe(
      "job=push\nticks=3\nendpoint=/api/public/community-cron\n",
    );
    expect(execute(plan, {}).output).toBe(
      "job=all\nticks=1\nendpoint=/api/public/community-cron\n",
    );
  });

  it("komplet dla zakresu: zielono", () => {
    expect(execute(configCheck, complete).status).toBe(0);
    expect(execute(configCheck, { ...complete, HAS_BILLING_SECRET: "false" }).status).toBe(0);
  });

  it.each([
    ["brak adresu", { BASE_URL: "" }, "COMMUNITY_CRON_SECRET"],
    ["brak sekretu społeczności", { HAS_COMMUNITY_SECRET: "false" }, "COMMUNITY_CRON_SECRET"],
    [
      "brak sekretu rozliczeń",
      { ENDPOINT: "/api/public/billing-cron", HAS_BILLING_SECRET: "false" },
      "BILLING_CRON_SECRET",
    ],
  ])("%s: błąd z nazwą braku", (_label, missing, secret) => {
    const run = execute(configCheck, { ...complete, ...missing });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("::error title=Scheduler nieskonfigurowany::");
    expect(run.stdout).toContain(`variables.APP_BASE_URL oraz secrets.${secret}`);
  });
});

// KONTRAKT ENV SKRYPTÓW (następca usuniętej w c3f0c0e72 bramki
// `check:workflow-env-contract`, zawężony do workflow operacyjnych). Incydent
// z nagłówka billing-nightly.yml: workflow eksportował PADDLE_SANDBOX_API_KEY,
// a sonda czytała STRIPE_SANDBOX_API_KEY - 40 minut snu i zielony przebieg.
describe.each([
  { workflow: "scheduler.yml", jobEnv: false },
  { workflow: "billing-nightly.yml", jobEnv: true },
])(
  "$workflow - każda zmienna env kroku ma odbiorcę w uruchamianym skrypcie",
  ({ workflow, jobEnv }) => {
    const source = readFileSync(`.github/workflows/${workflow}`, "utf8");
    const lines = source.split("\n");
    const envKeys = (block: readonly string[]): string[] => {
      const at = block.findIndex((line) => line.trim() === "env:");
      if (at < 0) return [];
      const base = indentOf(block[at]!);
      const keys: string[] = [];
      for (const line of block.slice(at + 1)) {
        if (line.trim() === "" || line.trim().startsWith("#")) continue;
        if (indentOf(line) <= base) break;
        const key = /^\s*([A-Z][A-Z0-9_]*):/.exec(line)?.[1];
        if (key && indentOf(line) === base + 2) keys.push(key);
      }
      return keys;
    };
    // Env joba: blok `env:` na poziomie `steps:` (przed listą kroków).
    const stepsAt = lines.findIndex((line) => line.trim() === "steps:");
    const jobKeys = jobEnv
      ? envKeys(
          lines.slice(0, stepsAt).filter((line) => indentOf(line) >= indentOf(lines[stepsAt]!)),
        )
      : [];
    const scriptSteps = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => /^\s+- name: /.test(line))
      .map(({ line }) => stepLines(source, line.trim().slice("- name: ".length)))
      .map((block) => ({
        block,
        script: /^\s*run: (?:bun|node) (scripts\/[\w./-]+\.(?:ts|mjs))\b/m.exec(
          block.join("\n"),
        )?.[1],
      }))
      .filter((step): step is { block: string[]; script: string } => step.script !== undefined);

    it("workflow uruchamia skrypty z repo", () => {
      expect(scriptSteps.length).toBeGreaterThan(0);
    });

    it.each(scriptSteps.map((step) => [step.block[0]!.trim(), step] as const))(
      "%s",
      (_name, step) => {
        const code = readFileSync(step.script, "utf8");
        const read = new Set(
          [...code.matchAll(/\benv\.([A-Z][A-Z0-9_]*)\b/g)].map((match) => match[1]!),
        );
        for (const key of [...jobKeys, ...envKeys(step.block)]) {
          expect(read, `${step.script} nie czyta ${key}`).toContain(key);
        }
      },
    );

    if (workflow === "billing-nightly.yml") {
      it("sekrety, których sonda WYMAGA (keys, dbKeys), są eksportowane krokom, które ich używają", () => {
        const probe = readFileSync("scripts/billing-renewal-probe.ts", "utf8");
        const required = (fn: string): string[] => {
          const body =
            new RegExp(`function ${fn}\\(\\)[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(probe)?.[1] ?? "";
          return [...body.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)].map((match) => match[1]!);
        };
        const operator = required("keys");
        const database = required("dbKeys");
        expect(operator).toEqual(["STRIPE_SANDBOX_API_KEY", "LOVABLE_API_KEY"]);
        expect(database).toEqual([
          "PROBE_SUPABASE_URL",
          "PROBE_SUPABASE_PUBLISHABLE_KEY",
          "BILLING_PROBE_TOKEN",
        ]);
        for (const step of scriptSteps) {
          const exported = new Set(envKeys(step.block));
          for (const key of operator) expect(exported, step.block[0]).toContain(key);
          if (step.block.join("\n").includes("billing-renewal-probe.ts verify")) {
            for (const key of database) expect(exported).toContain(key);
          }
        }
      });
    }
  },
);

describe("billing-nightly.yml - kontrola wstępna wypisuje komplet brakujących sekretów", () => {
  const workflow = readFileSync(".github/workflows/billing-nightly.yml", "utf8");
  const preflight = runScript(workflow, "Sprawdź konfigurację sondy");
  const ALL = [
    "STRIPE_SANDBOX_API_KEY",
    "LOVABLE_API_KEY",
    "PROBE_SUPABASE_URL",
    "PROBE_SUPABASE_PUBLISHABLE_KEY",
    "BILLING_PROBE_TOKEN",
  ] as const;
  const present = (names: readonly string[]): Record<string, string> =>
    Object.fromEntries(ALL.map((name) => [`HAS_${name}`, String(names.includes(name))]));

  it("przebieg bez sekretów: jeden błąd z PIĘCIOMA nazwami", () => {
    const run = execute(preflight, present([]));
    expect(run.status).toBe(1);
    expect(run.stdout).toContain(
      `::error title=Sonda rozliczeń nieskonfigurowana::Brak sekretów repozytorium: ${ALL.join(" ")}.`,
    );
  });

  it("dwa klucze operatora dodane: błąd od razu wskazuje trzy sekrety kroku weryfikacji", () => {
    const run = execute(preflight, present(["STRIPE_SANDBOX_API_KEY", "LOVABLE_API_KEY"]));
    expect(run.status).toBe(1);
    expect(run.stdout).toContain(
      "Brak sekretów repozytorium: PROBE_SUPABASE_URL PROBE_SUPABASE_PUBLISHABLE_KEY BILLING_PROBE_TOKEN.",
    );
  });

  it("komplet: zielono, a sonda zawsze działa w trybie ścisłym", () => {
    const complete = execute(preflight, present(ALL));
    expect(complete.status).toBe(0);
    expect(complete.summary).toContain("konfiguracja kompletna");
    expect(workflow).toContain('PROBE_REQUIRE_CONFIG: "true"');
  });
});
