import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { exportAll, importAll, validateBackup, wipeAll } from '../src/db/backup';
import { deleteDoc, getDoc, getDocs, saveDoc } from '../src/db/repo';
import { layoutDiagram, wrap } from '../src/lib/diagram';
import {
  addNode, docContents, docText, emptyDoc, insertCol, linkNodes, moveCol, nearestColor, newBlock, parseCells, parseMermaid, parsePasted, pasteCells,
  removeCol, removeNode, setCell, sortRows, type DiagramBlock, type TableBlock,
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

  it('place toutes les cases sans chevauchement, même avec une boucle', () => {
    let d = parseMermaid(MERMAID)!;
    d = linkNodes(d, d.nodes.at(-1)!.id, d.nodes[0].id);
    for (const dir of ['TB', 'LR'] as const) {
      const l = layoutDiagram({ ...d, dir }, measure);
      expect(l.nodes).toHaveLength(7);
      expect(l.links).toHaveLength(8);
      for (const a of l.nodes) {
        expect(a.x - a.w / 2).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w / 2).toBeLessThanOrEqual(l.w);
        for (const b of l.nodes) if (a !== b) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2).toBe(true);
      }
    }
    expect(wrap('anticonstitutionnellement oui', 60, (s) => s.length * 7).every((s) => s.length * 7 <= 60)).toBe(true);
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
