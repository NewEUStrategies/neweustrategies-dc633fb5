import { fitColumns } from "./tileGrid";

/**
 * Siatka cennika w obu edytorach: tyle kolumn, ile planów, bez pustego miejsca z boku i bez
 * karty zostawionej samej w wierszu.
 */
export const planGrid = (plans: number) =>
  plans % 4 ? fitColumns(Math.min(plans, 3), 200) : fitColumns(4, 170);
