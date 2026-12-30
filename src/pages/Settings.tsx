import {
  Bell, Check, Database, Download, HardDrive, LayoutGrid, Moon, ShieldCheck, Sun, Upload, User,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { backupStatus, download, importAll, saveBackupFile, toCSV, validateBackup, wipeAll } from '../db/backup';
import { loadDemo } from '../db/demo';
import { getDocs, getVisited, log } from '../db/repo';
import { Switch, TimePicker } from '../components/controls';
import { Page } from '../components/layout';
import { Card, Field, Modal, Seg, Stepper, useConfirm, useToast } from '../components/ui';
import { fmt, fmtDateTime, todayKey } from '../lib/dates';
import { askPermission, notificationsSupported } from '../lib/notifications';
import { hashPin, requestPersistence, storageInfo } from '../lib/security';
import { WIDGETS, setPrefs, usePrefs } from '../lib/settings';
import { dayMood, withJournalMoods } from '../lib/mood';
import { count } from '../lib/text';
import { SyncCard } from '../components/SyncCard';
import { getLink } from '../sync/store';
import { leave } from '../sync/manager';

export default function SettingsPage() {
  const prefs = usePrefs();
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageInfo>> | null>(null);
  const [pinModal, setPinModal] = useState(false);
  const [wipe, setWipe] = useState(false);
  const linked = !!useLiveQuery(() => getLink(), []);
  const [perm, setPerm] = useState<string>(notificationsSupported() ? Notification.permission : 'unsupported');

  useEffect(() => { storageInfo().then(setStorage); }, []);
  useEffect(() => { const id = location.hash.match(/#(data|sync)$/)?.[1]; if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }, []);
  if (!prefs) return null;

  const exportJSON = async () => {
    await saveBackupFile();
    toast('Sauvegarde téléchargée');
  };
  const exportCSV = async (table: 'tasks' | 'habitLogs' | 'health' | 'journal' | 'timeLogs') => {
    const rows = (await db.table(table).toArray()) as Record<string, unknown>[];
    const cols = {
      tasks: ['date', 'start', 'title', 'kind', 'priority', 'area', 'duration', 'done', 'notes'],
      habitLogs: ['date', 'habitId', 'done'],
      health: ['date', 'sleepHours', 'sleepQuality', 'activityMinutes', 'activityType', 'waterGlasses', 'energy', 'mood', 'note'],
      journal: ['date', 'mood', 'rating', 'content', 'wins', 'lessons', 'gratitude', 'tomorrow'],
      timeLogs: ['date', 'area', 'label', 'minutes'],
    }[table];
    let data = rows;
    if (table === 'habitLogs') {
      const habits = new Map((await db.habits.toArray()).map((h) => [h.id, h.name]));
      data = rows.map((r) => ({ ...r, habitId: habits.get(r.habitId as string) ?? r.habitId }));
    }
    // L'humeur du jour est la même dans les deux fichiers, où qu'elle ait été notée.
    if (table === 'health') data = withJournalMoods(await db.health.toArray(), await db.journal.toArray()).map((h) => ({ ...h }));
    if (table === 'journal') {
      const health = new Map((await db.health.toArray()).map((h) => [h.date, h]));
      data = (await db.journal.toArray()).map((j) => ({ ...j, mood: dayMood(health.get(j.date), j) }));
    }
    download(`life-os-${table}-${todayKey()}.csv`, '\ufeff' + toCSV(data, cols), 'text/csv;charset=utf-8');
  };
  const onImport = async (file: File) => {
    try {
      const b = validateBackup(JSON.parse(await file.text()));
      const total = Object.values(b.data).reduce((a, r) => a + (r?.length ?? 0), 0);
      if (!(await confirm(`Restaurer la sauvegarde du ${/^\d{4}-\d\d-\d\d/.test(b.exportedAt) ? fmt(b.exportedAt.slice(0, 10), 'd MMMM yyyy') : b.exportedAt} (${count(total, 'élément')}) ? Toutes les données actuelles seront remplacées${linked ? ', ici puis sur vos autres appareils' : ''}.`, 'Restaurer'))) return;
      await importAll(b);
      toast('Sauvegarde restaurée');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Fichier invalide');
    }
  };
  const backup = backupStatus(prefs.lastBackupAt);

  return (
    <Page title="Réglages" sub={linked ? 'Synchronisé entre vos appareils' : 'Tout est enregistré sur cet appareil'} add={null}>
      <div className="grid grid-2 top">
        <div className="col gap-16">
        <Card title="Profil et apparence" icon={<User size={16} />}>
          <div className="col gap-16">
            <Field label="Prénom"><input className="input" value={prefs.name} onChange={(e) => setPrefs({ name: e.target.value })} /></Field>
            <Field label="Thème" group><Seg label="Thème" value={prefs.theme} onChange={(theme) => setPrefs({ theme })} options={[{ id: 'dark', label: <span className="row gap-8"><Moon size={14} />Sombre</span> }, { id: 'light', label: <span className="row gap-8"><Sun size={14} />Clair</span> }]} /></Field>
            <div className="setting">
              <div><span className="name">Tableau de bord</span><span className="tiny muted">{count(prefs.widgets.filter((w) => w.visible).length, 'carte affichée')} sur {WIDGETS.length}</span></div>
              <Link to="/?edit=1" className="btn sm"><LayoutGrid size={14} />Personnaliser</Link>
            </div>
          </div>
        </Card>

        <Card title="Journée et objectifs santé" icon={<Sun size={16} />}>
          <div className="grid grid-2 keep">
            <Field label="Début de journée"><TimePicker label="Début de journée" value={prefs.dayStart} onChange={(dayStart) => dayStart && setPrefs({ dayStart })} /></Field>
            <Field label="Fin de journée"><TimePicker label="Fin de journée" value={prefs.dayEnd} onChange={(dayEnd) => dayEnd && setPrefs({ dayEnd })} /></Field>
          </div>
          <div className="col gap-12 mt-16">
            <div className="setting"><span className="name">Sommeil visé</span><Stepper label="Sommeil visé" value={prefs.goals.sleep} step={0.5} min={4} max={12} format={(v) => `${String(v).replace('.', ',')} h`} onChange={(sleep) => setPrefs({ goals: { ...prefs.goals, sleep } })} /></div>
            <div className="setting"><span className="name">Verres d'eau par jour</span><Stepper label="Verres d'eau par jour" value={prefs.goals.water} min={1} max={20} onChange={(water) => setPrefs({ goals: { ...prefs.goals, water } })} /></div>
            <div className="setting"><span className="name">Activité par jour</span><Stepper label="Activité par jour" value={prefs.goals.activity} step={5} min={5} max={240} format={(v) => `${v} min`} onChange={(activity) => setPrefs({ goals: { ...prefs.goals, activity } })} /></div>
          </div>
        </Card>

        <Card title="Stockage" icon={<HardDrive size={16} />}>
          <div className="setting">
            <div><span className="name">Protéger mes données</span><span className="tiny muted">Évite que le navigateur les supprime s'il manque de place</span></div>
            {storage?.persisted ? <span className="small good row gap-4"><Check size={15} />Activé</span>
              : <button className="btn sm" onClick={async () => { const r = await requestPersistence(); setStorage(await storageInfo()); toast(r ? 'Protection activée' : 'Le navigateur a refusé : installez l\'application ou ajoutez-la à vos favoris'); }}>Activer</button>}
          </div>
          {storage?.usage != null && <p className="tiny muted mt-8">Espace utilisé : {(storage.usage / 1024 / 1024).toFixed(1).replace('.', ',')} Mo</p>}
        </Card>
        </div>
        <div className="col gap-16">
        <Card title="Rappels" icon={<Bell size={16} />}>
          {perm === 'unsupported' ? <p className="small muted">Ce navigateur ne prend pas en charge les notifications.</p> : (
            <div className="col gap-12">
              <Switch on={prefs.notifications.enabled} onChange={async (enabled) => {
                if (enabled && perm !== 'granted') {
                  const p = await askPermission();
                  setPerm(p);
                  if (p !== 'granted') { toast('Autorisation refusée par le navigateur'); return; }
                }
                setPrefs({ notifications: { ...prefs.notifications, enabled } });
              }}>Activer les rappels</Switch>
              {perm === 'denied' && <p className="tiny" style={{ color: 'var(--critical)' }}>Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du navigateur.</p>}
              <div className="grid grid-2 keep">
                <Field label="Planifier ma journée"><TimePicker label="Planifier ma journée" clearable value={prefs.notifications.planning} onChange={(planning) => setPrefs({ notifications: { ...prefs.notifications, planning } })} /></Field>
                <Field label="Point du jour"><TimePicker label="Point du jour" clearable value={prefs.notifications.journal} onChange={(journal) => setPrefs({ notifications: { ...prefs.notifications, journal } })} /></Field>
              </div>
              <Switch on={prefs.notifications.habits} onChange={(habits) => setPrefs({ notifications: { ...prefs.notifications, habits } })} hint="À l'heure choisie sur chaque habitude">Habitudes</Switch>
              <Switch on={prefs.notifications.tasks} onChange={(tasks) => setPrefs({ notifications: { ...prefs.notifications, tasks } })}>Tâches et événements</Switch>
              <p className="tiny faint">Les rappels s'affichent tant que Life OS est ouvert, dans un onglet ou comme application installée.</p>
            </div>
          )}
        </Card>

        <Card title="Sécurité et confidentialité" icon={<ShieldCheck size={16} />}>
          <div className="col gap-12">
            <div className="setting">
              <div><span className="name">Code de verrouillage</span><span className="tiny muted">{prefs.lock.enabled ? 'Activé' : 'Demandé à chaque ouverture'}</span></div>
              {prefs.lock.enabled
                ? <button className="btn sm" onClick={async () => { if (await confirm('Désactiver le code de verrouillage ?', 'Désactiver')) setPrefs({ lock: { enabled: false, autoLockMin: prefs.lock.autoLockMin } }); }}>Désactiver</button>
                : <button className="btn sm" onClick={() => setPinModal(true)}>Définir un code</button>}
            </div>
            {prefs.lock.enabled && (
              <div className="setting"><span className="name">Verrouiller après inactivité</span>
                <Stepper label="Verrouiller après inactivité" value={prefs.lock.autoLockMin} min={1} max={120} format={(v) => `${v} min`} onChange={(autoLockMin) => setPrefs({ lock: { ...prefs.lock, autoLockMin } })} />
              </div>
            )}
            <ul className="small muted plain">
              <li>{linked ? 'Vos données sont dans ce navigateur, avec une copie chiffrée en ligne que seuls vos appareils peuvent lire. Aucun suivi.' : 'Vos données restent dans ce navigateur et ne sont envoyées nulle part tant que vous n\'activez pas la synchronisation. Aucun suivi.'}</li>
              <li>Le code protège l'écran, mais ne chiffre pas les données : une personne qui utilise votre session d'ordinateur pourrait les retrouver.</li>
            </ul>
          </div>
        </Card>

        </div>
      </div>

      <div className="mt-16" id="sync"><SyncCard demo={prefs.demo} /></div>

      <div className="mt-16" id="data">
        <Card title="Sauvegarde et données" icon={<Database size={16} />}>
          <div className="grid grid-2 gap-24">
            <div className="col gap-12">
              <h3 className="sub-head">Sauvegarde complète</h3>
              <p className="small muted">Un fichier qui contient tout : tâches, objectifs, habitudes, santé, journal, notes, pays visités, réglages et historique. Gardez-en une copie ailleurs que sur cet appareil.</p>
              <p className={`small ${backup.due ? 'warn' : 'muted'}`}>
                {prefs.lastBackupAt ? `Dernière sauvegarde : ${fmtDateTime(prefs.lastBackupAt)}${backup.due ? ' (plus d\'une semaine)' : ''}` : 'Aucune sauvegarde pour l\'instant.'}
              </p>
              <div className="row wrap gap-8">
                <button className="btn primary" onClick={exportJSON}><Download size={15} />Sauvegarder</button>
                <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={15} />Restaurer…</button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
              </div>
            </div>
            <div className="col gap-12">
              <h3 className="sub-head">Export pour tableur</h3>
              <p className="small muted">Pour retrouver vos données dans Excel, Numbers ou Google Sheets.</p>
              <div className="row wrap gap-8">
                <button className="btn sm" onClick={() => exportCSV('tasks')}>Tâches</button>
                <button className="btn sm" onClick={() => exportCSV('habitLogs')}>Habitudes</button>
                <button className="btn sm" onClick={() => exportCSV('health')}>Santé</button>
                <button className="btn sm" onClick={() => exportCSV('timeLogs')}>Temps</button>
                <button className="btn sm" onClick={() => exportCSV('journal')}>Journal</button>
              </div>
            </div>
          </div>
          <div className="row wrap gap-8 mt-24" style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
            {prefs.demo ? (
              <button className="btn" onClick={async () => { await wipeAll(true); await setPrefs({ demo: false }); await log({ entity: 'data', action: 'reset', label: 'Données d\'exemple effacées' }); toast('Données d\'exemple effacées : à vous de jouer'); }}>Effacer les données d'exemple</button>
            ) : (
              <button className="btn" onClick={async () => {
                if (linked) { toast('Impossible tant que la synchronisation est active : l\'exemple se mélangerait à vos données.'); return; }
                if ((await db.tasks.count()) + (await db.habits.count()) + (await db.goals.count()) + Object.keys(await getVisited()).length + (await getDocs()).length > 0) { toast('L\'exemple ne se charge que si tout est vide : vos données ne seront pas mélangées.'); return; }
                await loadDemo(); await setPrefs({ demo: true }); toast('Données d\'exemple chargées');
              }}>Charger des données d'exemple</button>
            )}
            <button className="btn danger" onClick={() => setWipe(true)}>Tout effacer…</button>
          </div>
        </Card>
      </div>

      {pinModal && <PinSetup onClose={() => setPinModal(false)} onSave={async (pin) => {
        const { salt, hash } = await hashPin(pin);
        await setPrefs({ lock: { enabled: true, salt, hash, autoLockMin: prefs.lock.autoLockMin } });
        setPinModal(false);
        toast('Code activé');
      }} />}
      {wipe && <WipeModal linked={linked} onClose={() => setWipe(false)} onConfirm={async () => {
        await leave(false); // d'abord : cet effacement ne doit pas se propager
        await wipeAll(true);
        await setPrefs({ demo: false, lastBackupAt: null });
        await log({ entity: 'data', action: 'reset', label: 'Toutes les données effacées' });
        setWipe(false);
        toast('Toutes les données ont été effacées');
      }} />}
      {node}
    </Page>
  );
}

function PinSetup({ onClose, onSave }: { onClose: () => void; onSave: (pin: string) => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const valid = /^\d{4,8}$/.test(a) && a === b;
  return (
    <Modal title="Définir un code" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" disabled={!valid} onClick={() => onSave(a)}>Activer</button>
    </>}>
      <p className="small muted">4 à 8 chiffres. En cas d'oubli, seule une restauration depuis une sauvegarde permet de récupérer vos données : exportez-les d'abord.</p>
      <Field label="Code"><input className="input" type="password" inputMode="numeric" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
      <Field label="Confirmer le code"><input className="input" type="password" inputMode="numeric" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
      {b && a !== b && <span className="tiny" style={{ color: 'var(--critical)' }}>Les codes ne correspondent pas.</span>}
    </Modal>
  );
}

function WipeModal({ linked, onClose, onConfirm }: { linked: boolean; onClose: () => void; onConfirm: () => void }) {
  const [txt, setTxt] = useState('');
  return (
    <Modal title="Tout effacer" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn danger solid" disabled={txt.trim().toUpperCase() !== 'EFFACER'} onClick={onConfirm}>Effacer définitivement</button>
    </>}>
      <p className="small muted">Tâches, objectifs, habitudes, santé, journal, notes et historique seront supprimés de cet appareil. Vos réglages sont conservés. Cette action est irréversible : exportez une sauvegarde avant si besoin.{linked && ' Cet appareil ne sera plus synchronisé ; vos autres appareils et la copie en ligne gardent tout.'}</p>
      <Field label="Tapez EFFACER pour confirmer"><input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} /></Field>
    </Modal>
  );
}
