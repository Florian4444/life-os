import type { DndContextProps, UniqueIdentifier } from '@dnd-kit/core';

/** Consignes et annonces en français pour les lecteurs d'écran pendant un déplacement. */
export function dndFr(ids: string[], labelOf: (id: string) => string): DndContextProps['accessibility'] {
  const name = (id: UniqueIdentifier) => `« ${labelOf(String(id))} »`;
  const place = (id: UniqueIdentifier) => `position ${ids.indexOf(String(id)) + 1} sur ${ids.length}`;
  return {
    screenReaderInstructions: { draggable: 'Appuyez sur Espace pour saisir l\'élément, déplacez-le avec les flèches, puis appuyez sur Espace pour le déposer ou sur Échap pour annuler.' },
    announcements: {
      onDragStart: ({ active }) => `${name(active.id)} saisi, ${place(active.id)}.`,
      onDragOver: ({ active, over }) => (over ? `${name(active.id)} déplacé en ${place(over.id)}.` : `${name(active.id)} n'est au-dessus d'aucun emplacement.`),
      onDragEnd: ({ active, over }) => (over ? `${name(active.id)} déposé en ${place(over.id)}.` : `${name(active.id)} remis à sa place.`),
      onDragCancel: ({ active }) => `Déplacement annulé, ${name(active.id)} remis à sa place.`,
    },
  };
}
