import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { exportAll, importAll, validateBackup, wipeAll } from '../src/db/backup';
import { deleteDoc, getDoc, getDocs, saveDoc } from '../src/db/repo';
import { layoutDiagram, trace, wrap } from '../src/lib/diagram';
import {
  addNode, docContents, docLegend, docText, emptyDoc, fitCols, insertCol, legendKeys, linkNodes, moveCol, nearestColor, newBlock, parseCells, parseMermaid, parsePasted, pasteCells,
  readLegend, removeCol, removeNode, setCell, sortRows, type DiagramBlock, type TableBlock,
} from '../src/lib/docs';

const table = (cols: string[], rows: string[][]): TableBlock => ({ id: 't', type: 'table', cols, rows });
const measure = (s: string, size: number) => s.length * size * 0.55;

const MERMAID = `flowchart TD
  A["⭐ Éditeur<br/>de code"]:::outil -->|envois| B[Dépôt]
  D[(Données<br>ouvertes)] -- "chaque lundi" --> C(Action « Données »)
  B --> C & P{{Publication}}
  C -. relance .-> P
  N["Nom de domaine"] -.->|DNS| P
  P ==> V([Visiteurs])
  classDef outil fill:#2850d8,color:#fff
  classDef prevu fill:#4b5563,stroke-dasharray: 5 5
  class N prevu
  style V fill:#3a7d44
`;

describe('tableaux', () => {
  it('écrit, déplace et supprime sans perdre de case', () => {
    const t = setCell(insertCol(table(['A', 'B'], [['1', '2']]), 2, 'C'), 0, 2, '3');
    expect(t).toMatchObject({ cols: ['A', 'B', 'C'], rows: [['1', '2', '3']] });
    expect(moveCol(t, 2, -1)).toMatchObject({ cols: ['A', 'C', 'B'], rows: [['1', '3', '2']] });
    expect(removeCol(t, 0)).toMatchObject({ cols: ['B', 'C'], rows: [['2', '3']] });
    expect(removeCol(table(['A'], [['1']]), 0).cols).toEqual(['A']);
  });

  it('trie nombres et textes à la française, vides à la fin, puis dans l\'autre sens', () => {
    const t = sortRows(table(['Prix'], [['1 250,50 €'], [''], ['12 €'], ['é'], ['300 €'], ['Z'], ['a']]), 0);
    expect(t.rows.flat()).toEqual(['12 €', '300 €', '1 250,50 €', 'a', 'é', 'Z', '']);
    expect(sortRows(t, 0).rows.flat()).toEqual(['Z', 'é', 'a', '1 250,50 €', '300 €', '12 €', '']);
  });

  it('répartit la largeur du téléphone entre trois colonnes, sans couper de mot', () => {
    const w = (s: string, size: number) => s.length * size * 0.55;
    const room = (t: TableBlock, width: number) => { const f = fitCols(t, width, 20, w); return { ...f, px: f.cols.map((c) => (c * width) / 100) }; };
    const t = room(table(['Service', 'Rôle', 'Statut'], [['Hébergement', 'Développement assisté avec une longue explication', '✅ Actif']]), 325);
    expect(t.px.reduce((a, b) => a + b, 0)).toBeCloseTo(325);
    expect(t.px[0]).toBeGreaterThanOrEqual(w('Hébergement', t.size) + 20);
    expect(t.px[1]).toBeGreaterThan(t.px[0]);
    expect(room(table(['A', 'B', 'C'], [['1', '2', '3']]), 325)).toMatchObject({ size: 16 });
    const url = room(table(['Nom', 'Adresse', 'État'], [['Site', `https://${'x'.repeat(80)}`, 'Actif']]), 325);
    expect(url.px.reduce((a, b) => a + b, 0)).toBeCloseTo(325);
    expect(url.px[2]).toBeGreaterThanOrEqual(w('Actif', url.size) + 20);
  });

  it('colle des cases de tableur en agrandissant le tableau', () => {
    expect(parseCells('a\t"b ""x""\nsuite"\r\nc\td\r\n')).toEqual([['a', 'b "x"\nsuite'], ['c', 'd']]);
    expect(parseCells('5" de long\tb')).toEqual([['5" de long', 'b']]);
    expect(pasteCells(table(['A', 'B'], [['1', '2']]), 0, 1, [['x', 'y'], ['z']])).toMatchObject({ cols: ['A', 'B', ''], rows: [['1', 'x', 'y'], ['', 'z', '']] });
    expect(pasteCells(table(['A'], []), -1, 0, [['Nom'], ['Léa']])).toMatchObject({ cols: ['Nom'], rows: [['Léa']] });
  });
});

describe('schémas', () => {
  it('lit un schéma copié depuis Notion', () => {
    const d = parseMermaid(MERMAID)!;
    const name = (id: string) => d.nodes.find((n) => n.id === id)!.label;
    expect(d.nodes.map((n) => n.label)).toEqual(['⭐ Éditeur\nde code', 'Dépôt', 'Données\nouvertes', 'Action « Données »', 'Publication', 'Nom de domaine', 'Visiteurs']);
    expect(d.links.map((l) => [name(l.from), name(l.to), l.label ?? '', !!l.dashed])).toEqual([
      ['⭐ Éditeur\nde code', 'Dépôt', 'envois', false], ['Données\nouvertes', 'Action « Données »', 'chaque lundi', false],
      ['Dépôt', 'Action « Données »', '', false], ['Dépôt', 'Publication', '', false], ['Action « Données »', 'Publication', 'relance', true],
      ['Nom de domaine', 'Publication', 'DNS', true], ['Publication', 'Visiteurs', '', false],
    ]);
    expect(d.nodes.find((n) => n.label === 'Nom de domaine')).toMatchObject({ color: 'gray', dashed: true });
    expect(d.nodes.at(-1)!.color).toBe('green');
    expect(parseMermaid('sequenceDiagram\n A->>B: x')).toBeNull();
  });

  it('retrouve la teinte la plus proche', () => {
    expect(['#2b50d6', '#7a28c8', '#b44c1f', '#3c7f43', '#4b5563', '#fff', '#d6336c'].map(nearestColor)).toEqual(['blue', 'violet', 'orange', 'green', 'gray', 'gray', 'pink']);
  });

  it('place toutes les cases sans chevauchement, même avec une boucle, et aucun trait ne traverse une case', async () => {
    let d = parseMermaid(MERMAID)!;
    d = linkNodes(d, d.nodes.at(-1)!.id, d.nodes[0].id);
    for (const [dir, width] of [['TB', Infinity], ['LR', Infinity], ['TB', 330]] as const) {
      const l = await layoutDiagram({ ...d, dir }, measure, width);
      expect(l.nodes).toHaveLength(7);
      expect(l.links).toHaveLength(8);
      for (const a of l.nodes) {
        expect(a.x - a.w / 2).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w / 2).toBeLessThanOrEqual(l.w);
        for (const b of l.nodes) if (a !== b) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2).toBe(true);
        for (const { points: p } of l.links) for (let i = 1; i < p.length; i++) {
          const inside = Math.max(p[i - 1].x, p[i].x) > a.x - a.w / 2 + 1 && Math.min(p[i - 1].x, p[i].x) < a.x + a.w / 2 - 1
            && Math.max(p[i - 1].y, p[i].y) > a.y - a.h / 2 + 1 && Math.min(p[i - 1].y, p[i].y) < a.y + a.h / 2 - 1;
          expect(inside).toBe(false);
        }
      }
    }
    expect((await layoutDiagram(d, measure, 330)).w).toBeLessThan((await layoutDiagram(d, measure)).w);
    expect(wrap('Action « Données »', 80, (s) => s.length * 7)).toEqual(['Action', '« Données »']);
    expect(wrap('anticonstitutionnellement oui', 60, (s) => s.length * 7).every((s) => s.length * 7 <= 60)).toBe(true);
  });

  it('un trait enjambe celui qu\'il croise', () => {
    expect(trace([{ x: 0, y: 0 }, { x: 50, y: 0 }], [[{ x: 20, y: -9 }, { x: 20, y: 9 }]])).toBe('M0.0,0.0L16.0,0.0A4,4 0 0 1 24.0,0.0L50.0,0.0');
    expect(trace([{ x: 0, y: 0 }, { x: 50, y: 0 }], [[{ x: 20, y: 0 }, { x: 20, y: 9 }]])).toBe('M0.0,0.0L50.0,0.0');
  });

  it('lit la légende écrite dans la page, et la saisie passe devant', () => {
    const text = 'Flèches pleines : flux en place. Flèches en pointillés : prévu.\n\nCouleurs des cases : 🔵 outils et services · 🟠 étapes automatiques · ⚪ prévu\n\n⭐ : compte créé. ☆ : compte à créer. Le reste.';
    expect(readLegend(text)).toEqual({ solid: 'Flux en place', dashed: 'Prévu', blue: 'Outils et services', orange: 'Étapes automatiques', gray: 'Prévu', '⭐': 'Compte créé', '☆': 'Compte à créer' });
    expect(readLegend('Un texte : sans légende. Prix 12 €')).toEqual({});
    expect(docLegend({ ...emptyDoc('x'), blocks: [{ id: 't', type: 'text', text }], legend: { blue: 'Outils', gray: '' } })).toMatchObject({ blue: 'Outils', gray: '', orange: 'Étapes automatiques' });
    expect(legendKeys(parseMermaid(MERMAID)!)).toEqual(['blue', 'green', 'gray', 'solid', 'dashed', '⭐']);
  });

  it('supprimer une case retire ses liens, et un lien n\'est jamais en double', () => {
    let d = newBlock('diagram') as DiagramBlock;
    const a = d.nodes[0].id;
    d = addNode(d, { id: 'b', label: 'B', color: 'green' }, a);
    expect(linkNodes(d, a, 'b')).toBe(d);
    expect(linkNodes(d, a, a)).toBe(d);
    expect(removeNode(d, 'b')).toMatchObject({ nodes: [{ id: a }], links: [] });
  });
});

describe('documents', () => {
  beforeEach(() => wipeAll());

  it('transforme une page copiée en blocs, sans rien perdre', () => {
    const { title, blocks } = parsePasted(`# Mes **outils**\n\nIntro avec un [lien](https://a.fr).\n- un\n- [x] fait\n\n## Vue d'ensemble\n\n| Outil | Site |\n| --- | :-: |\n| Dépôt \\| code | ✅ public |\n| Hébergement |\n\n\`\`\`mermaid\n${MERMAID}\`\`\`\n\n\`\`\`js\nlet x = 1\n\`\`\`\nFin`);
    expect(title).toBe('Mes outils');
    expect(blocks.map((b) => b.type)).toEqual(['text', 'heading', 'table', 'diagram', 'text', 'text']);
    expect(blocks[0]).toMatchObject({ text: 'Intro avec un lien (https://a.fr).\n• un\n✓ fait' });
    expect(blocks[2]).toMatchObject({ cols: ['Outil', 'Site'], rows: [['Dépôt | code', '✅ public'], ['Hébergement', '']] });
    expect(parsePasted('a\tb\n1\t2').blocks).toMatchObject([{ type: 'table', cols: ['a', 'b'], rows: [['1', '2']] }]);
    expect(parsePasted(MERMAID).blocks).toMatchObject([{ type: 'diagram' }]);
    expect(parsePasted('un | deux\nsimple texte').blocks).toMatchObject([{ type: 'text', text: 'un | deux\nsimple texte' }]);
  });

  it('enregistre, retrouve après sauvegarde et supprime', async () => {
    await saveDoc(emptyDoc('x'));
    expect(await getDocs()).toEqual([]);
    const doc = { ...emptyDoc('x'), title: 'Outils', blocks: [table(['A'], [['valeur']]), parseMermaid(MERMAID)!] };
    await saveDoc(doc);
    const saved = (await getDoc('x'))!;
    expect(docContents(saved)).toBe('1 tableau, 1 schéma');
    expect(docText(saved)).toContain('valeur');
    const json = JSON.parse(JSON.stringify(await exportAll()));
    await wipeAll();
    expect(await getDocs()).toEqual([]);
    await importAll(validateBackup(json));
    expect(await getDoc('x')).toEqual(saved);
    await saveDoc({ ...saved, title: 'Renommé' });
    expect((await getDoc('x'))!.createdAt).toBe(saved.createdAt);
    expect((await db.history.where('id').above(0).toArray()).filter((h) => h.entity === 'document').map((h) => h.action)).toEqual(['create']);
    await deleteDoc(saved);
    expect(await getDocs()).toEqual([]);
  });
});
