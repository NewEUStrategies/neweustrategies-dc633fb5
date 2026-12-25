// Ikony bloków „Ikona z tekstem" i „Siatka zalet" - jeden zbiór dla strony
// i dla wyboru w panelu, żeby panel nie proponował ikony, której strona nie zna.
import {
  Award,
  Check,
  Clock,
  Flame,
  Gauge,
  Gem,
  Globe,
  Heart,
  Leaf,
  Lightbulb,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Target,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";

export const BLOCK_ICONS = {
  star: Star,
  heart: Heart,
  zap: Zap,
  shield: Shield,
  trophy: Trophy,
  rocket: Rocket,
  sparkles: Sparkles,
  check: Check,
  clock: Clock,
  globe: Globe,
  users: Users,
  award: Award,
  gem: Gem,
  flame: Flame,
  leaf: Leaf,
  target: Target,
  lightbulb: Lightbulb,
  gauge: Gauge,
} as const satisfies Record<string, LucideIcon>;

export type BlockIconName = keyof typeof BLOCK_ICONS;

/** Nieznana nazwa (starszy dokument, import) rysuje się jako gwiazdka. */
export function blockIcon(name: string): LucideIcon {
  return Object.hasOwn(BLOCK_ICONS, name) ? BLOCK_ICONS[name as BlockIconName] : Star;
}
