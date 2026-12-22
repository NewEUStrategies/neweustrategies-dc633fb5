// Pole dotyku 44 px dla drobnych kontrolek czatu. Powiększa je niewidoczny
// pseudoelement, więc rysunek i układ zostają takie same; bez dotyku ma zero px.

/** Ikona, od której sąsiedzi stoją dalej niż 14 px. */
export const TOUCH_BOX = "relative after:absolute pointer-coarse:after:-inset-3.5";

/** Kontrolka w rzędzie: rośnie tylko w pionie, żeby nie wejść na tę obok. */
export const TOUCH_ROW =
  "relative after:absolute after:inset-x-0 pointer-coarse:after:-inset-y-3.5";

/** Zakładka 26 px tuż pod polem tekstowym: 6 px w górę, 12 px w dół. */
export const TOUCH_TAB =
  "relative after:absolute after:inset-x-0 pointer-coarse:after:-top-1.5 pointer-coarse:after:-bottom-3";
