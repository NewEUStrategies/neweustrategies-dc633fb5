import { expect } from "vitest";

const arm: unknown = Reflect.get(globalThis, "__nesArmDomProbe");
if (typeof arm !== "function")
  throw new Error("sonda DOM działa tylko ze środowiskiem domProbe.ts");
arm(expect.getState().testPath);
