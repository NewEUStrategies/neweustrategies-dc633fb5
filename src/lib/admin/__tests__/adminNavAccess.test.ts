// Menu nie obiecuje więcej, niż baza oddaje danej roli.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adminNavItemKey, buildAdminNavGroups } from "@/lib/admin/adminNav";
import {
  ADMIN_SCREEN_RULE_PATHS,
  isAdminScreenListed,
  missingAdminScreenLevel,
} from "@/lib/admin/adminNavAccess";

type TFn = Parameters<typeof buildAdminNavGroups>[0]["t"];
const t = ((key: string) => key) as unknown as TFn;

const ADMIN = { isAdmin: true, roles: ["admin"] };
const EDITOR = { isAdmin: false, roles: ["editor"] };
const AUTHOR = { isAdmin: false, roles: ["author"] };

function menu(session: { isAdmin: boolean; roles: string[] }) {
  return buildAdminNavGroups({ t, isSuperAdmin: false, clubPending: 0, ...session });
}
const paths = (session: { isAdmin: boolean; roles: string[] }) =>
  menu(session).flatMap((group) => group.items.map(adminNavItemKey));

describe("menu panelu a rola", () => {
  it("autor widzi tylko to, w czym może pracować", () => {
    expect(paths(AUTHOR)).toEqual([
      "/admin",
      "/admin/posts",
      "/admin/pages",
      "/admin/media",
      "/admin/tags",
      "/admin/glossary",
      "/admin/podcasts",
      "/admin/live-blog",
      "/admin/hiring",
    ]);
  });

  it("redaktor nie dostaje rozliczeń, klubów ani ustawień serwisu", () => {
    const items = paths(EDITOR);
    for (const allowed of ["/admin/crm", "/admin/coupons", "/admin/newsletter", "/admin/events"]) {
      expect(items).toContain(allowed);
    }
    for (const hidden of [
      "/admin/billing",
      "/admin/members",
      "/admin/community/clubs",
      "/admin/events/types",
      "/admin/theme-options",
      "/admin/settings",
      "/admin/users",
    ]) {
      expect(items).not.toContain(hidden);
    }
  });

  it("grupa bez ani jednej pozycji znika - nie zostaje sam nagłówek", () => {
    const groups = menu(AUTHOR);
    expect(groups.every((group) => group.items.length > 0)).toBe(true);
    expect(groups.map((group) => group.id)).not.toContain("billing");
  });

  it("administrator widzi każdy ekran z tabeli, który jest w menu", () => {
    expect(paths(ADMIN).every((path) => isAdminScreenListed(path, ADMIN))).toBe(true);
  });
});

describe("wejście z adresu", () => {
  it("podstrona dziedziczy próg po ekranie nadrzędnym", () => {
    expect(missingAdminScreenLevel("/admin/crm/123", AUTHOR)).toBe("editor");
    expect(missingAdminScreenLevel("/admin/community/clubs/topics", EDITOR)).toBe("admin");
    expect(missingAdminScreenLevel("/admin/community/badges", EDITOR)).toBe("admin");
    expect(missingAdminScreenLevel("/admin/community/chat", EDITOR)).toBeNull();
  });

  it("ustawienia czytelne dla redakcji zostają dostępne z adresu, choć nie ma ich w menu", () => {
    expect(isAdminScreenListed("/admin/toc", EDITOR)).toBe(false);
    expect(missingAdminScreenLevel("/admin/toc", EDITOR)).toBeNull();
  });

  it("ekran bez wpisu jest dla całej redakcji", () => {
    expect(missingAdminScreenLevel("/admin/posts/abc", AUTHOR)).toBeNull();
    expect(missingAdminScreenLevel("/admin", AUTHOR)).toBeNull();
  });
});

it("tabela wskazuje wyłącznie istniejące trasy", () => {
  const routes = new Set(
    [...readFileSync("src/routeTree.gen.ts", "utf8").matchAll(/fullPath: '([^']+)'/g)].map((m) =>
      m[1].replace(/\/$/, ""),
    ),
  );
  expect(ADMIN_SCREEN_RULE_PATHS.filter((path) => !routes.has(path))).toEqual([]);
});

it("zapytania do ekspertów obsługuje superadministrator, nie każdy administrator", () => {
  const path = "/admin/expert-requests";
  const admin = { isAdmin: true, roles: ["admin"] };
  const superAdmin = { isAdmin: true, roles: ["super_admin"] };
  expect(isAdminScreenListed(path, admin)).toBe(false);
  expect(missingAdminScreenLevel(path, admin)).toBe("superAdmin");
  expect(isAdminScreenListed(path, superAdmin)).toBe(true);
  expect(missingAdminScreenLevel(path, superAdmin)).toBeNull();
});
