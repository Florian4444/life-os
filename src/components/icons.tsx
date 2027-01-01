import {
  Apple, BedDouble, BicepsFlexed, BookOpen, Brain, BrushCleaning, ChevronDown, ChevronUp, ChevronsUp, Euro, Flower2, GlassWater, Guitar,
  HandHeart, Heart, Laptop, Moon, Palette, PenLine, PersonCycling, PersonRunning, PersonSwimming, PersonWalking, Phone, PhoneOff, Pill,
  Salad, Sparkles, Speech, Sprout, Sun, Target, Toothbrush, TreePine, type LucideIcon,
} from 'lucide-react';
import type { Priority } from '../db/schema';
import { PRIORITIES } from '../lib/areas';
import type { Theme } from '../lib/settings';

export const THEME_ICONS: Record<Theme, LucideIcon> = { dark: Moon, light: Sun, sapin: TreePine };

/* ---------- Habitudes ---------- */

// La base enregistre un caractère par habitude. Il reste la clé, inchangée : les données et sauvegardes existantes
// gardent leur sens, seul l'affichage passe par une icône dessinée.
export const HABIT_ICONS: { key: string; icon: LucideIcon; label: string }[] = [
  { key: '✨', icon: Sparkles, label: 'Étincelles' },
  { key: '🧘', icon: Flower2, label: 'Méditation' },
  { key: '📖', icon: BookOpen, label: 'Lecture' },
  { key: '🏃', icon: PersonRunning, label: 'Course' },
  { key: '💪', icon: BicepsFlexed, label: 'Musculation' },
  { key: '🚶', icon: PersonWalking, label: 'Marche' },
  { key: '🚴', icon: PersonCycling, label: 'Vélo' },
  { key: '🏊', icon: PersonSwimming, label: 'Natation' },
  { key: '💧', icon: GlassWater, label: 'Eau' },
  { key: '🥗', icon: Salad, label: 'Repas équilibré' },
  { key: '🍎', icon: Apple, label: 'Fruit' },
  { key: '😴', icon: BedDouble, label: 'Sommeil' },
  { key: '🌙', icon: Moon, label: 'Soirée' },
  { key: '☀️', icon: Sun, label: 'Matin' },
  { key: '✍️', icon: PenLine, label: 'Écriture' },
  { key: '🎯', icon: Target, label: 'Objectif' },
  { key: '🧠', icon: Brain, label: 'Réflexion' },
  { key: '🎸', icon: Guitar, label: 'Musique' },
  { key: '🎨', icon: Palette, label: 'Création' },
  { key: '💶', icon: Euro, label: 'Budget' },
  { key: '📵', icon: PhoneOff, label: 'Sans écran' },
  { key: '🧹', icon: BrushCleaning, label: 'Ménage' },
  { key: '🙏', icon: HandHeart, label: 'Gratitude' },
  { key: '❤️', icon: Heart, label: 'Proches' },
  { key: '📞', icon: Phone, label: 'Appel' },
  { key: '🌱', icon: Sprout, label: 'Nature' },
  { key: '🦷', icon: Toothbrush, label: 'Hygiène' },
  { key: '💊', icon: Pill, label: 'Traitement' },
  { key: '🧑‍💻', icon: Laptop, label: 'Ordinateur' },
  { key: '🗣️', icon: Speech, label: 'Langue' },
];

// Le sélecteur de variante (U+FE0F) peut manquer selon la source d'un import : il est ignoré à la comparaison.
const bare = (s: string) => s.replace(/\ufe0f/g, '');
const BY_KEY = new Map(HABIT_ICONS.map((h) => [bare(h.key), h.icon]));

export function HabitIcon({ icon, size = 18 }: { icon: string; size?: number }) {
  const Icon = BY_KEY.get(bare(icon));
  // Caractère inconnu (sauvegarde modifiée à la main) : il est affiché tel quel plutôt que remplacé.
  return Icon ? <Icon size={size} aria-hidden /> : <span aria-hidden style={{ fontSize: size * 0.9, lineHeight: 1 }}>{icon}</span>;
}

/* ---------- Échelles de 1 à 5 : un même dessin qui évolue ---------- */

const MOUTHS = ['M8 16.6c1-2 2.4-2.9 4-2.9s3 .9 4 2.9', 'M8.3 15.9c1-1.1 2.2-1.6 3.7-1.6s2.7.5 3.7 1.6', 'M8.5 15.2h7', 'M8.3 14.4c1 1.1 2.2 1.6 3.7 1.6s2.7-.5 3.7-1.6', 'M7.6 13.6c.7 2.4 2.3 3.6 4.4 3.6s3.7-1.2 4.4-3.6z'];

export function FaceIcon({ level, size = 20 }: { level: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9.25" />
      <path d="M9 9.4v.6M15 9.4v.6" strokeWidth={2.2} />
      <path d={MOUTHS[level - 1]} fill={level === 5 ? 'currentColor' : 'none'} fillOpacity={0.25} />
    </svg>
  );
}

export function EnergyIcon({ level, size = 20 }: { level: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="6.75" width="17.5" height="10.5" rx="3" />
      <path d="M22.2 10.6v2.8" />
      <rect x="4.6" y="9.35" width={2.46 * level} height="5.3" rx="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export const MOOD_LABELS = ['Très mauvaise', 'Mauvaise', 'Neutre', 'Bonne', 'Excellente'];
export const ENERGY_LABELS = ['Épuisé', 'Fatigué', 'Correct', 'En forme', 'Plein d\'énergie'];
export const SLEEP_LABELS = ['Très mauvaise', 'Mauvaise', 'Moyenne', 'Bonne', 'Excellente'];
export const MEAL_LABELS = SLEEP_LABELS;

/* ---------- Priorité : forme, texte et couleur ---------- */

const PRIO_ICON: Record<Priority, LucideIcon> = { high: ChevronsUp, medium: ChevronUp, low: ChevronDown };

export function PriorityTag({ priority }: { priority: Priority }) {
  const Icon = PRIO_ICON[priority];
  const label = PRIORITIES.find((p) => p.id === priority)?.label ?? priority;
  return <span className={`prio-tag ${priority}`}><Icon size={14} strokeWidth={2.4} aria-hidden /><span className="sr-only">Priorité </span>{label}</span>;
}

/* ---------- Marque ---------- */

/** Une journée en cours : l'anneau presque bouclé et son point d'avancée. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" />
      <path d="M16 8a8 8 0 1 1-7.4 5" fill="none" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.4" stroke="none" />
    </svg>
  );
}
