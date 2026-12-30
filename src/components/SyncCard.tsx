import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CloudOff, Copy, ExternalLink, RefreshCw, Smartphone, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fmtDateTime, fmtTime, dayKey, todayKey } from '../lib/dates';
import { count } from '../lib/text';
import { readCode } from '../sync/crypto';
import { SyncError, readUrl } from '../sync/engine';
import { ISSUES, clearInvite, getInvite, join, leave, linkFor, run, settleLoss, usePhase, useSkipped } from '../sync/manager';
import { getLink, type Link } from '../sync/store';
import { Card, Field, Modal, Seg, useToast } from './ui';

const DEPLOY = 'https://deploy.workers.cloudflare.com/?url=https://github.com/Florian4444/life-os/tree/main/worker';
const WHY: Record<string, string> = {
  offline: 'Service injoignable. Vérifiez la connexion et l\'adresse.',
  claimed: 'Ce service est déjà relié à un code. Choisissez « J\'ai déjà un code ».',
  denied: 'Ce code n\'est pas celui du service. Vérifiez-le sur votre autre appareil.',
  stopped: 'Ce service est encore vide. Commencez par « Premier appareil ».',
  failed: 'Cette adresse ne répond pas comme un service Life OS.',
};
const why = (e: unknown) => WHY[e instanceof SyncError ? e.code : 'failed'] ?? WHY.failed;

/** Réglages : garder le téléphone et l'ordinateur à jour l'un avec l'autre. */
export function SyncCard({ demo }: { demo: boolean }) {
  const link = useLiveQuery(async () => (await getLink()) ?? null, []);
  const [open, setOpen] = useState<'join' | 'add' | 'stop' | null>(() => (getInvite() ? 'join' : null));
  if (link === undefined) return null;
  return (
    <Card title="Synchronisation" icon={<RefreshCw size={16} />}>
      {link ? <Linked link={link} onAdd={() => setOpen('add')} onStop={() => setOpen('stop')} /> : (
        <div className="col gap-12">
          <p className="small muted">Pour retrouver les mêmes données sur votre téléphone et votre ordinateur. Elles sont chiffrées avant de quitter l'appareil, avec un code connu de vous uniquement, puis rangées dans votre propre espace en ligne gratuit.</p>
          {demo ? <p className="small muted">Effacez d'abord les données d'exemple.</p>
            : <button className="btn primary self-start" onClick={() => setOpen('join')}>Activer la synchronisation</button>}
        </div>
      )}
      {open === 'join' && !link && !demo && <JoinModal onClose={() => { clearInvite(); setOpen(null); }} onDone={(first) => { clearInvite(); setOpen(first ? 'add' : null); }} />}
      {open === 'add' && link && <AddModal link={link} onClose={() => setOpen(null)} />}
      {open === 'stop' && link && <StopModal link={link} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function Linked({ link, onAdd, onStop }: { link: Link; onAdd: () => void; onStop: () => void }) {
  const phase = usePhase();
  const skipped = useSkipped();
  const last = link.lastAt ? (dayKey(new Date(link.lastAt)) === todayKey() ? `aujourd'hui à ${fmtTime(link.lastAt)}` : `le ${fmtDateTime(link.lastAt)}`) : null;
  const blocked = link.issue && link.issue !== 'failed' ? link.issue : null;
  const state = blocked ? <><TriangleAlert size={15} className="warn" aria-hidden />{ISSUES[blocked]}</>
    : phase === 'busy' ? <><RefreshCw size={15} className="faint" aria-hidden />Synchronisation en cours…</>
      : phase === 'offline' ? <><CloudOff size={15} className="faint" aria-hidden />Hors ligne : reprise automatique dès que possible</>
        : phase === 'held' ? <><RefreshCw size={15} className="faint" aria-hidden />Du nouveau arrive, dès la fin de votre saisie</>
          : link.issue === 'failed' ? <><TriangleAlert size={15} className="warn" aria-hidden />Le dernier essai a échoué, un nouvel essai suivra</>
            : <><Check size={15} className="good" aria-hidden />{last ? 'À jour' : 'Première synchronisation…'}</>;
  return (
    <div className="col gap-16">
      <div className="col gap-4">
        <span className="name sync-state" role="status">{state}</span>
        <span className="tiny muted">{last ? `Dernière synchronisation ${last}` : 'Pas encore synchronisé'}</span>
        {skipped > 0 && <span className="tiny warn">{count(skipped, 'élément')} trop lourd{skipped > 1 ? 's' : ''} pour être envoyé{skipped > 1 ? 's' : ''} : {skipped > 1 ? 'ils restent' : 'il reste'} sur cet appareil.</span>}
      </div>
      {blocked === 'lost' && (
        <div className="col gap-8">
          <p className="small muted">{count(link.count, 'élément')} synchronisé{link.count > 1 ? 's' : ''} ne se trouve{link.count > 1 ? 'nt' : ''} plus ici. Rien n'a été supprimé sur vos autres appareils.</p>
          <div className="row wrap gap-8">
            <button className="btn primary" onClick={() => settleLoss(true)}>Tout récupérer</button>
            <button className="btn danger" onClick={() => settleLoss(false)}>Supprimer partout</button>
          </div>
        </div>
      )}
      <div className="row wrap gap-8">
        {!blocked && <button className="btn" disabled={phase === 'busy'} onClick={() => run({ now: true })}><RefreshCw size={15} />Synchroniser</button>}
        {(!blocked || blocked === 'lost') && <button className="btn" onClick={onAdd}><Smartphone size={15} />Ajouter un appareil</button>}
        <button className="btn ghost" onClick={onStop}>Arrêter…</button>
      </div>
    </div>
  );
}

function JoinModal({ onClose, onDone }: { onClose: () => void; onDone: (first: boolean) => void }) {
  const invite = getInvite();
  const [mode, setMode] = useState<'first' | 'code'>(invite ? 'code' : 'first');
  const [url, setUrl] = useState(invite ? new URL(invite.url).host : '');
  const [code, setCode] = useState(invite?.code ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const first = mode === 'first';
  const go = async () => {
    const u = readUrl(url);
    const c = first ? null : readCode(code);
    if (!u) { setErr('L\'adresse du service se termine par « workers.dev ».'); return; }
    if (!first && !c) { setErr('Le code compte 24 caractères, par groupes de quatre.'); return; }
    setBusy(true);
    setErr('');
    try { await join(u, c); onDone(first); if (!first) toast('Synchronisation activée'); } catch (e) { setErr(why(e)); setBusy(false); }
  };
  return (
    <Modal title="Activer la synchronisation" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" disabled={busy || !url.trim() || (!first && !code.trim())} onClick={go}>{busy ? 'Connexion…' : first ? 'Créer mon code' : 'Relier cet appareil'}</button>
    </>}>
      <Seg label="Cet appareil" value={mode} onChange={(m) => { setMode(m); setErr(''); }} options={[{ id: 'first', label: 'Premier appareil' }, { id: 'code', label: 'J\'ai déjà un code' }]} />
      {first && (
        <ol className="small muted plain">
          <li>Ouvrez Cloudflare, créez un compte gratuit, reliez votre compte GitHub, puis validez la création du service.
            <a className="inline-link row gap-4 sync-open" href={DEPLOY} target="_blank" rel="noreferrer">Créer mon service<ExternalLink size={14} aria-hidden /></a></li>
          <li>Copiez l'adresse affichée à la fin : elle se termine par « workers.dev ».</li>
          <li>Collez-la ici.</li>
        </ol>
      )}
      <Field label="Adresse du service"><input className="input" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="life-os-sync.exemple.workers.dev" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
      {!first && <Field label="Code de liaison"><input className="input sync-code" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
      {!first && <p className="tiny muted">Les données des deux appareils seront réunies. Si celui-ci en contient déjà, une sauvegarde est téléchargée avant.</p>}
      {invite && <p className="tiny muted">Ne continuez que si cette adresse est bien la vôtre.</p>}
      {err && <p className="small crit" role="alert">{err}</p>}
    </Modal>
  );
}

function AddModal({ link, onClose }: { link: Link; onClose: () => void }) {
  const [qr, setQr] = useState('');
  const toast = useToast();
  const host = new URL(link.url).host;
  useEffect(() => {
    let on = true;
    void import('qrcode-generator').then(({ default: make }) => {
      const q = make(0, 'M');
      q.addData(linkFor(link));
      q.make();
      const n = q.getModuleCount();
      let d = '';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
      if (on) setQr(`${n + 6}|${d}`);
    });
    return () => { on = false; };
  }, [link]);
  const [size, path] = qr.split('|');
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); toast(`${what} copié${what === 'Adresse' ? 'e' : ''}`); } catch { toast('Copie impossible : sélectionnez le texte'); } };
  return (
    <Modal title="Ajouter un appareil" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>J'ai noté le code</button>}>
      <p className="small muted">Avec un téléphone, scannez ce code. Sur un ordinateur, ouvrez Life OS, puis Réglages, « Synchronisation », « J'ai déjà un code ».</p>
      <div className="sync-qr">{path && <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Code à scanner avec l'autre appareil" shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d={path} fill="#000" /></svg>}</div>
      <div className="setting"><div><span className="tiny muted">Adresse du service</span><span className="sync-value">{host}</span></div><button className="btn sm icon" aria-label="Copier l'adresse" title="Copier l'adresse" onClick={() => copy(host, 'Adresse')}><Copy size={15} /></button></div>
      <div className="setting"><div><span className="tiny muted">Code de liaison</span><span className="sync-value sync-code">{link.code}</span></div><button className="btn sm icon" aria-label="Copier le code" title="Copier le code" onClick={() => copy(link.code, 'Code')}><Copy size={15} /></button></div>
      <p className="tiny muted">Gardez ce code en lieu sûr et ne le partagez pas : il ouvre toutes vos données. Personne ne peut le retrouver à votre place.</p>
    </Modal>
  );
}

function StopModal({ link, onClose }: { link: Link; onClose: () => void }) {
  const [erase, setErase] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const online = link.issue !== 'denied' && link.issue !== 'stopped';
  const go = async () => {
    setBusy(true);
    try { await leave(erase); toast('Synchronisation arrêtée'); onClose(); } catch (e) { setErr(why(e)); setBusy(false); }
  };
  return (
    <Modal title="Arrêter la synchronisation" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className={erase ? 'btn danger solid' : 'btn primary'} disabled={busy} onClick={go}>{erase ? 'Arrêter partout' : 'Arrêter ici'}</button>
    </>}>
      {online && <Seg label="Arrêter" value={erase ? 'all' : 'here'} onChange={(v) => setErase(v === 'all')} options={[{ id: 'here', label: 'Cet appareil' }, { id: 'all', label: 'Tous les appareils' }]} />}
      <p className="small muted">{erase ? 'La copie en ligne est effacée et la synchronisation s\'arrête sur tous vos appareils. Chacun garde ses données actuelles.' : 'Cet appareil garde ses données, mais ne reçoit et n\'envoie plus rien.'}{!erase && online && ' Notez le code avant si aucun autre appareil n\'est relié.'}</p>
      {err && <p className="small crit" role="alert">{err}</p>}
    </Modal>
  );
}
