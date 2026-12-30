import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { backupStatus, saveBackupFile } from '../db/backup';
import { db } from '../db/db';
import { getDocs } from '../db/repo';
import { usePrefs } from '../lib/settings';
import { useSyncAlert } from '../sync/manager';
import { useToast } from './ui';

const SNOOZE_KEY = 'lifeos.backupSnooze';
const SNOOZE_DAYS = 3;

/** Faut-il rappeler la sauvegarde ? Jamais sur une base vide ni sur les données d'exemple. */
export function useBackupReminder(): { due: boolean; days: number | null } {
  const prefs = usePrefs();
  const filled = useLiveQuery(async () => {
    for (const t of [db.tasks, db.goals, db.habits, db.journal, db.health, db.notes, db.books]) if (await t.count()) return true;
    if ((await getDocs()).length) return true;
    return false;
  }, []);
  if (!prefs || prefs.demo || !filled) return { due: false, days: null };
  return backupStatus(prefs.lastBackupAt);
}

/** Rappel discret, sur le tableau de bord uniquement. */
export function BackupStrip() {
  const { due, days } = useBackupReminder();
  const toast = useToast();
  const [snoozed, setSnoozed] = useState(() => Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now());
  const sync = useSyncAlert();
  if (sync) {
    return (
      <div className="strip" role="note">
        <ShieldAlert size={16} className="warn" aria-hidden />
        <span className="grow">{sync}</span>
        <Link className="link" to="/settings#sync">Voir</Link>
      </div>
    );
  }
  if (!due || snoozed) return null;
  return (
    <div className="strip" role="note">
      <ShieldAlert size={16} className="warn" aria-hidden />
      <span className="grow">{days === null ? <>Aucune sauvegarde<span className="long"> de vos données pour l'instant</span></> : <>Dernière sauvegarde il y a {days} jours</>}</span>
      <button className="link" onClick={async () => { await saveBackupFile(); toast('Sauvegarde téléchargée'); }}>Sauvegarder</button>
      <button className="link faint" aria-label="Me le rappeler dans 3 jours" title="Me le rappeler dans 3 jours"
        onClick={() => { localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86400000)); setSnoozed(true); }}><X size={15} /></button>
    </div>
  );
}
