import {
  Bell, Database, Download, HardDrive, LayoutGrid, Lock, Palette, ShieldCheck, Sun, Upload, User,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { backupStatus, download, importAll, saveBackupFile, toCSV, validateBackup, wipeAll } from '../db/backup';
import { loadDemo } from '../db/demo';
import { log } from '../db/repo';
import { Switch, TimePicker } from '../components/controls';
import { Page } from '../components/layout';
import { Card, Field, Modal, Seg, Stepper, useConfirm, useToast } from '../components/ui';
import { fmtDateTime, todayKey } from '../lib/dates';
import { askPermission, notificationsSupported } from '../lib/notifications';
import { hashPin, requestPersistence, storageInfo } from '../lib/security';
import { WIDGETS, setPrefs, usePrefs } from '../lib/settings';

export default function SettingsPage() {
  const prefs = usePrefs();
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageInfo>> | null>(null);
  const [pinModal, setPinModal] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [perm, setPerm] = useState<string>(notificationsSupported() ? Notification.permission : 'unsupported');

  useEffect(() => { storageInfo().then(setStorage); }, []);
  useEffect(() => { if (location.hash.includes('#data')) document.getElementById('data')?.scrollIntoView({ behavior: 'smooth' }); }, []);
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
    download(`life-os-${table}-${todayKey()}.csv`, '\ufeff' + toCSV(data, cols), 'text/csv;charset=utf-8');
  };
  const onImport = async (file: File) => {
    try {
      const b = validateBackup(JSON.parse(await file.text()));
      const total = Object.values(b.data).reduce((a, r) => a + (r?.length ?? 0), 0);
      if (!(await confirm(`Restaurer la sauvegarde du ${b.exportedAt.slice(0, 10)} (${total} éléments) ? Toutes les données actuelles seront remplacées.`, 'Restaurer'))) return;
      await importAll(b);
      toast('Sauvegarde restaurée');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Fichier invalide');
    }
  };
  const backup = backupStatus(prefs.lastBackupAt);

  return (
    <Page title="Réglages" sub="Profil, apparence, rappels, sécurité et données">
      <div className="grid grid-2">
        <Card title="Profil" icon={<User size={16} />}>
          <Field label="Prénom"><input className="input" value={prefs.name} onChange={(e) => setPrefs({ name: e.target.value })} /></Field>
        </Card>

        <Card title="Apparence" icon={<Palette size={16} />}>
          <Seg value={prefs.theme} onChange={(theme) => setPrefs({ theme })} options={[{ id: 'dark', label: 'Sombre' }, { id: 'light', label: <span className="row gap-4"><Sun size={14} />Clair</span> }]} />
          <div className="row between mt-16">
            <span className="small muted">Ordre et choix des cartes du tableau de bord</span>
            <Link to="/" className="btn sm"><LayoutGrid size={14} />Personnaliser</Link>
          </div>
          <p className="tiny faint mt-8">{prefs.widgets.filter((w) => w.visible).length} cartes affichées sur {WIDGETS.length}.</p>
        </Card>

        <Card title="Journée et objectifs santé">
          <div className="grid grid-2">
            <Field label="Début de journée"><TimePicker label="Début de journée" value={prefs.dayStart} onChange={(dayStart) => dayStart && setPrefs({ dayStart })} /></Field>
            <Field label="Fin de journée"><TimePicker label="Fin de journée" value={prefs.dayEnd} onChange={(dayEnd) => dayEnd && setPrefs({ dayEnd })} /></Field>
          </div>
          <div className="col gap-12 mt-16">
            <div className="row between"><span className="small">Sommeil visé</span><Stepper value={prefs.goals.sleep} step={0.5} min={4} max={12} format={(v) => `${String(v).replace('.', ',')} h`} onChange={(sleep) => setPrefs({ goals: { ...prefs.goals, sleep } })} /></div>
            <div className="row between"><span className="small">Verres d'eau par jour</span><Stepper value={prefs.goals.water} min={1} max={20} onChange={(water) => setPrefs({ goals: { ...prefs.goals, water } })} /></div>
            <div className="row between"><span className="small">Activité par jour</span><Stepper value={prefs.goals.activity} step={5} min={5} max={240} format={(v) => `${v} min`} onChange={(activity) => setPrefs({ goals: { ...prefs.goals, activity } })} /></div>
          </div>
        </Card>

        <Card title="Notifications" icon={<Bell size={16} />}>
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
              <div className="grid grid-2">
                <Field label="Planifier ma journée"><TimePicker label="Planifier ma journée" clearable value={prefs.notifications.planning} onChange={(planning) => setPrefs({ notifications: { ...prefs.notifications, planning } })} /></Field>
                <Field label="Bilan du soir"><TimePicker label="Bilan du soir" clearable value={prefs.notifications.journal} onChange={(journal) => setPrefs({ notifications: { ...prefs.notifications, journal } })} /></Field>
              </div>
              <Switch on={prefs.notifications.habits} onChange={(habits) => setPrefs({ notifications: { ...prefs.notifications, habits } })} hint="À l'heure choisie sur chaque habitude">Habitudes</Switch>
              <Switch on={prefs.notifications.tasks} onChange={(tasks) => setPrefs({ notifications: { ...prefs.notifications, tasks } })}>Tâches et événements</Switch>
              <p className="tiny faint">Les rappels s'affichent tant que Life OS est ouvert, dans un onglet ou comme application installée.</p>
            </div>
          )}
        </Card>

        <Card title="Sécurité et confidentialité" icon={<ShieldCheck size={16} />}>
          <div className="col gap-12">
            <div className="row between">
              <span className="row gap-8"><Lock size={15} className="faint" />Code de verrouillage</span>
              {prefs.lock.enabled
                ? <button className="btn sm" onClick={async () => { if (await confirm('Désactiver le code de verrouillage ?', 'Désactiver')) setPrefs({ lock: { enabled: false, autoLockMin: prefs.lock.autoLockMin } }); }}>Désactiver</button>
                : <button className="btn sm primary" onClick={() => setPinModal(true)}>Définir un code</button>}
            </div>
            {prefs.lock.enabled && (
              <div className="row between"><span className="small">Verrouiller après inactivité</span>
                <Stepper value={prefs.lock.autoLockMin} min={1} max={120} format={(v) => `${v} min`} onChange={(autoLockMin) => setPrefs({ lock: { ...prefs.lock, autoLockMin } })} />
              </div>
            )}
            <ul className="small muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Vos données restent dans ce navigateur et ne sont jamais envoyées ailleurs.</li>
              <li>Votre code n'est jamais enregistré en clair.</li>
              <li>Le code protège l'accès à l'écran, mais ne chiffre pas les données : une personne qui utilise votre session d'ordinateur pourrait les retrouver.</li>
              <li>Aucun suivi, aucun service extérieur.</li>
            </ul>
          </div>
        </Card>

        <Card title="Stockage" icon={<HardDrive size={16} />}>
          <div className="col gap-8 small">
            <div className="row between"><span>Protection contre l'effacement automatique</span>
              {storage?.persisted ? <span className="chip good">Activé</span>
                : <button className="btn sm" onClick={async () => { const r = await requestPersistence(); setStorage(await storageInfo()); toast(r ? 'Protection activée' : 'Le navigateur a refusé : installez l\'application ou ajoutez-la à vos favoris'); }}>Activer</button>}
            </div>
            <span className="muted">Évite que le navigateur supprime vos données s'il manque de place.</span>
            {storage?.usage != null && <span className="faint">Espace utilisé : {(storage.usage / 1024 / 1024).toFixed(1).replace('.', ',')} Mo</span>}
          </div>
        </Card>
      </div>

      <div className="mt-16" id="data">
        <Card title="Données" icon={<Database size={16} />}>
          <div className="grid grid-2 gap-24">
            <div className="col gap-12">
              <strong>Sauvegarde complète</strong>
              <p className="small muted">Un fichier qui contient tout : tâches, objectifs, habitudes, santé, journal, notes, réglages et historique. Gardez-en une copie ailleurs que sur cet appareil.</p>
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
              <strong>Export pour tableur</strong>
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
              <button className="btn primary" onClick={async () => { await wipeAll(true); await setPrefs({ demo: false }); await log({ entity: 'data', action: 'reset', label: 'Données d\'exemple effacées' }); toast('Données d\'exemple effacées : à vous de jouer'); }}>Effacer les données d'exemple</button>
            ) : (
              <button className="btn" onClick={async () => {
                if ((await db.tasks.count()) + (await db.habits.count()) + (await db.goals.count()) > 0) { toast('Chargez l\'exemple sur une base vide uniquement (effacez ou exportez d\'abord).'); return; }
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
      {wipe && <WipeModal onClose={() => setWipe(false)} onConfirm={async () => {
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

function WipeModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: () => void }) {
  const [txt, setTxt] = useState('');
  return (
    <Modal title="Tout effacer" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn danger solid" disabled={txt.trim().toUpperCase() !== 'EFFACER'} onClick={onConfirm}>Effacer définitivement</button>
    </>}>
      <p className="small muted">Tâches, objectifs, habitudes, santé, journal, notes et historique seront supprimés de cet appareil. Vos réglages sont conservés. Cette action est irréversible : exportez une sauvegarde avant si besoin.</p>
      <Field label="Tapez EFFACER pour confirmer"><input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} /></Field>
    </Modal>
  );
}
