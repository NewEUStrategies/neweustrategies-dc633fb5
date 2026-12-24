// Przykład wstawiany z biblioteki widgetów. Każdy punkt ma nazwę, bo sama kropka nie mówi,
// którędy biegnie trasa.
export const CORRIDOR_SAMPLE = [
  "Bałtyk–Adriatyk|Baltic–Adriatic; 1; 54.35,18.65 Gdańsk > 52.23,21.01 Warszawa|Warsaw > 50.06,19.94 Kraków > 48.21,16.37 Wiedeń|Vienna > 45.44,12.32 Wenecja|Venice",
  "Morze Północne–Bałtyk|North Sea–Baltic; 3; 51.51,-0.13 Londyn|London > 52.52,13.40 Berlin > 52.23,21.01 Warszawa|Warsaw > 54.69,25.28 Wilno|Vilnius",
  "Ren–Dunaj|Rhine–Danube; 5; 48.86,2.35 Paryż|Paris > 48.14,11.58 Monachium|Munich > 48.21,16.37 Wiedeń|Vienna > 44.43,26.10 Bukareszt|Bucharest",
].join("\n");

export const CORRIDOR_SAMPLE_NODES = [
  "54.35,18.65; Gdańsk",
  "45.44,12.32; Wenecja|Venice",
  "51.96,4.13; Rotterdam",
  "44.43,26.10; Bukareszt|Bucharest",
].join("\n");
