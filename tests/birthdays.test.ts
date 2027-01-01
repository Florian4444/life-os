import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportAll, importAll, validateBackup, wipeAll } from '../src/db/backup';
import { db } from '../src/db/db';
import { deleteBirthday, getBirthdays, saveBirthday } from '../src/db/repo';
import type { Birthday } from '../src/db/schema';
import { ageLabel, birthdayIn, birthdaysBetween, inDays, monthDays, upcoming, yearError } from '../src/lib/birthdays';
import { searchAll } from '../src/lib/search';

const b = (name: string, date: string, year: number | null = null): Birthday => ({ id: name, name, date, year, note: '', createdAt: 0, updatedAt: 0 });
const short = (l: { birthday: Birthday; date: string; age: number | null }[]) => l.map((o) => [o.birthday.name, o.date, o.age]);

describe('anniversaires : calculs', () => {
  it('fête un 29 février le 28 les années ordinaires', () => {
    expect(birthdayIn({ date: '02-29' }, 2027)).toBe('2027-02-28');
    expect(birthdayIn({ date: '02-29' }, 2028)).toBe('2028-02-29');
    expect(birthdayIn({ date: '02-29' }, 2100)).toBe('2100-02-28');
  });
  it('donne le prochain de chacun, aujourd\'hui compris, et passe à l\'année suivante ensuite', () => {
    const list = [b('hier', '05-09', 1990), b('ce jour', '05-10', 2000), b('fin', '12-31')];
    expect(short(upcoming(list, '2027-05-10'))).toEqual([['ce jour', '2027-05-10', 27], ['fin', '2027-12-31', null], ['hier', '2028-05-09', 38]]);
  });
  it('un nouveau-né fête son premier anniversaire l\'année d\'après', () => {
    expect(short(upcoming([b('bébé', '05-10', 2027)], '2027-05-10'))).toEqual([['bébé', '2028-05-10', 1]]);
  });
  it('couvre une période à cheval sur deux années, sans rien avant la naissance', () => {
    const list = [b('Ana', '01-02', 2000), b('Bob', '12-30', 1980), b('né en 2027', '01-03', 2027), b('loin', '06-01')];
    expect(short(birthdaysBetween(list, '2026-12-28', '2027-01-31'))).toEqual([['Bob', '2026-12-30', 46], ['Ana', '2027-01-02', 27]]);
  });
  it('contrôle la date de naissance', () => {
    const at = (y: string, d = '05-10') => yearError(y, d, '2027-05-10');
    expect([at(''), at('1990'), at('2027')]).toEqual([null, null, null]);
    expect([at('90'), at('1850'), at('2027', '05-11'), at('2023', '02-29')].every(Boolean)).toBe(true);
    expect([monthDays(2), monthDays(2, 2023), monthDays(4), monthDays(12)]).toEqual([29, 28, 30, 31]);
  });
  it('écrit les délais et les âges en français', () => {
    expect([0, 1, 2].map((n) => inDays(`2027-05-1${n}`, '2027-05-10'))).toEqual(['aujourd\'hui', 'demain', 'dans 2 jours']);
    expect([ageLabel(1), ageLabel(30), ageLabel(null)]).toEqual(['1 an', '30 ans', null]);
  });
});

describe('anniversaires : enregistrement', () => {
  beforeEach(() => wipeAll());
  const lea = { id: 'lea', name: 'Léa', date: '05-10', year: 1995, note: 'Chocolat' };

  it('modifie sans doublon, garde la date de création, et se restaure après suppression', async () => {
    await saveBirthday(lea);
    const first = (await getBirthdays())[0];
    await saveBirthday({ ...lea, name: 'Léa M.' });
    const [cur, ...rest] = await getBirthdays();
    expect([cur.name, cur.createdAt, rest.length]).toEqual(['Léa M.', first.createdAt, 0]);
    await deleteBirthday(cur);
    expect(await getBirthdays()).toEqual([]);
    await saveBirthday(cur); // « Annuler »
    expect(await getBirthdays()).toMatchObject([{ name: 'Léa M.', createdAt: first.createdAt }]);
    expect((await db.history.toArray()).map((e) => e.action)).toEqual(['create', 'delete', 'create']);
  });
  it('suit la sauvegarde complète et se retrouve par la recherche', async () => {
    await saveBirthday(lea);
    const json = JSON.parse(JSON.stringify(await exportAll()));
    await wipeAll();
    await importAll(validateBackup(json));
    expect(await getBirthdays()).toMatchObject([lea]);
    expect((await searchAll('lea')).map((r) => [r.type, r.to])).toEqual([['Anniversaire', '/birthdays?open=lea']]);
  });
});
