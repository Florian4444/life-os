import Dexie, { type EntityTable } from 'dexie';

// Suivi de la synchronisation, dans une base à part : la base de Life OS n'est ni modifiée ni alourdie,
// et le code de liaison ne se retrouve jamais dans un fichier de sauvegarde.

/** Dernière version commune d'une ligne ; `row` vaut null si elle est supprimée. */
export interface Base { key: string; row: string | null; seq: number }

/** `lost` : trop de données ont disparu d'ici d'un coup. `denied` : code refusé. `stopped` : copie en ligne effacée ailleurs. */
export type Issue = 'lost' | 'denied' | 'stopped' | 'failed';
export interface Link { id: 'link'; url: string; code: string; space: string | null; since: number; lastAt: number | null; issue: Issue | null; count: number }

export class SyncDB extends Dexie {
  base!: EntityTable<Base, 'key'>;
  link!: EntityTable<Link, 'id'>;
  constructor(name = 'life-os-sync') {
    super(name);
    this.version(1).stores({ base: 'key', link: 'id' });
  }
}
export const syncDb = new SyncDB();
export const getLink = (s: SyncDB = syncDb): Promise<Link | undefined> => s.link.get('link');

/** Oublie la synchronisation sur cet appareil ; les données restent en place. */
export async function forget(s: SyncDB = syncDb): Promise<void> {
  await s.transaction('rw', [s.base, s.link], async () => { await s.base.clear(); await s.link.clear(); });
}
