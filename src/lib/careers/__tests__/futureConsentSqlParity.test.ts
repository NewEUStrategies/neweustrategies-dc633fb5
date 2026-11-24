// Parytet TS <-> SQL zgody na przyszłe rekrutacje.
//
// Okres zgody jest częścią TREŚCI zgody (`RECRUITMENT_FUTURE_MONTHS`
// w recruitmentConsent.ts: „przez 12 miesięcy od dnia wyrażenia zgody"), a bazę
// liczy migracja 20261123120000 (założenie procesu i decyzja z linku). Gdyby
// rozjechały się po zmianie jednej strony, kandydat dostawałby zgodę na inny
// okres niż ten, który przeczytał - test czyta plik migracji jak bramki check:sql-*.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  RECRUITMENT_FUTURE_KEY,
  RECRUITMENT_FUTURE_MONTHS,
  RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS,
  RECRUITMENT_RETENTION_DEFAULT_DAYS,
} from "../recruitmentConsent";

const MIGRATION = resolve(
  __dirname,
  "../../../../supabase/migrations/20261123120000_careers_future_consent_application_retention.sql",
);

describe("zgoda na przyszłe rekrutacje: parytet z migracją", () => {
  const sql = readFileSync(MIGRATION, "utf8");

  it("baza liczy okres zgody tą samą liczbą miesięcy co treść zgody", () => {
    const months = [...sql.matchAll(/make_interval\(months => (\d+)\)/g)].map((m) => Number(m[1]));
    // Założenie procesu z formularza i udzielenie/przedłużenie z linku.
    expect(months.length).toBeGreaterThanOrEqual(2);
    for (const value of months) expect(value).toBe(RECRUITMENT_FUTURE_MONTHS);
  });

  it("wyzwalacz założenia procesu czyta klucz zgody z modułu treści", () => {
    expect(sql).toContain(`c ->> 'key' = '${RECRUITMENT_FUTURE_KEY}'`);
    expect(sql).toContain(`'${RECRUITMENT_FUTURE_KEY}'`);
  });

  it("okres przechowywania zablokowany w bazie na wartości z klauzuli", () => {
    // Klauzula i E0/E1 podają 12 miesięcy; baza wyrównuje dane i odrzuca
    // każdą inną liczbę dni (decyzja 2026-11-23).
    expect(RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS).toBe(12);
    expect(RECRUITMENT_RETENTION_DEFAULT_DAYS).toBe(365);
    expect(sql).toContain(`CHECK (cv_retention_days = ${RECRUITMENT_RETENTION_DEFAULT_DAYS})`);
    expect(sql).toContain(
      `SET cv_retention_days = ${RECRUITMENT_RETENTION_DEFAULT_DAYS} WHERE cv_retention_days <> ${RECRUITMENT_RETENTION_DEFAULT_DAYS}`,
    );
  });
});
