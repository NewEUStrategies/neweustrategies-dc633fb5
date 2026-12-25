// Ikony wycofane z serwisu: rodzina „sparkles" (iskierki) razem z różdżką
// „wand 2", która jest starą nazwą jednej z nich. Kod ich nie importuje, wybieraki nie
// proponują, a nazwa zapisana wcześniej w bazie rysuje się jako gwiazdka.
const RETIRED = /sparkles?$|^(?:stars|wand[-_ ]?2)$/i;

export function isRetiredIconName(name: string): boolean {
  return RETIRED.test(name.trim());
}
