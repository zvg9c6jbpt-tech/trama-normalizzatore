// La sessione del Normalizzatore, senza Electron: foglio in entrata, foglio corretto in uscita, e niente altro sul disco.
import { describe, it, expect, afterAll } from 'vitest';
import ExcelJS from 'exceljs';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COLONNE } from 'trama-nucleo/motore/colonne.js';
import { leggiFoglio } from 'trama-nucleo/foglio/foglio.js';
import { apri, salva } from '../src/sessione.js';

const cartella = mkdtempSync(join(tmpdir(), 'trama-norm-'));
afterAll(() => rmSync(cartella, { recursive: true, force: true }));

type R = Record<string, string>;
async function foglio(nome: string, righe: R[], intestazione: string[] = [...COLONNE]): Promise<string> {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Foglio'); ws.addRow(intestazione);
  for (const r of righe) ws.addRow(intestazione.map(c => r[c] ?? ''));
  const p = join(cartella, nome); await wb.xlsx.writeFile(p); return p;
}
const semplici = (n: number): R[] => Array.from({ length: n }, (_, i) => ({ Segnatura: `b. ${1 + Math.floor(i / 10)}, fasc. ${1 + (i % 10)}`, Titolo: `  Atti  contro Mario Rossi ${i} `, 'Estremi cronologici': '1650' }));
const nomiFogli = async (p: string) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(p); return wb.worksheets.map(w => w.name); };

describe('apri', () => {
  it('conta le schede a cui manca un campo fondamentale, come le elencherà «Da correggere»', async () => {
    const piena = { Segnatura: 'b. 1, fasc. 1', Titolo: 'Atti', 'Estremo remoto': '1650', 'Luoghi citati o indicizzati': 'Napoli', Soggettario: 'Eresia' };
    const p = await foglio('mancanze.xlsx', [piena, { ...piena, Segnatura: 'b. 1, fasc. 2', Soggettario: '' }, { ...piena, Segnatura: 'b. 1, fasc. 3', 'Estremo remoto': '', 'Luoghi citati o indicizzati': '' }]);
    expect((await apri(p)).riepilogo.mancanze).toBe(3);
  });
  it('dà l\'elenco di tutte le buste e di tutte le schede lette, anche quella che resta fuori', async () => {
    const p = await foglio('elenco.xlsx', [...semplici(3), { Segnatura: 'b. 2, fasc. 1', Titolo: 'Altro' }, { Segnatura: 'b. 12A, fasc. 2', Titolo: 'Non ammessa' }]);
    const { riepilogo } = await apri(p);
    expect(riepilogo.elenco.totali).toEqual({ buste: 3, schede: 5, fuori: 1 });   // busta 1, busta 2 e «senza busta» (la segnatura non ammessa)
    expect(riepilogo.elenco.schede.map(s => s.riga)).toEqual([2, 3, 4, 5, 6]);
    expect(riepilogo.elenco.schede[4]!.fuori).toMatch(/Segnatura/);
    expect(riepilogo.elenco.schede.filter(s => !s.fuori).length).toBe(riepilogo.righe - riepilogo.respinte.length);
  });
  it('normalizza un foglio senza archivio né fondo nelle segnature, senza archivio di dati', async () => {
    const p = await foglio('senza-fondo.xlsx', semplici(3));
    const { riepilogo } = await apri(p);
    expect(riepilogo.righe).toBe(3);
    expect(riepilogo.origine.archivio).toBeNull();
    expect(riepilogo.nome).toBe('senza-fondo.xlsx');
  });
  it('segnala le colonne fuori dal modello senza perderle', async () => {
    const p = await foglio('extra.xlsx', semplici(2).map(r => ({ ...r, 'Colonna mia': 'x' })), [...COLONNE, 'Colonna mia']);
    expect((await apri(p)).riepilogo.sconosciute).toEqual(['Colonna mia']);
  });
  it('un csv rinominato, un file vuoto e un file che non c\'è dànno un messaggio chiaro', async () => {
    const csv = join(cartella, 'finto.xlsx'); writeFileSync(csv, 'Segnatura;Titolo\nb. 1;Atti\n');
    const vuoto = join(cartella, 'vuoto.xlsx'); writeFileSync(vuoto, '');
    await expect(apri(csv)).rejects.toThrow('non è un foglio Excel');
    await expect(apri(vuoto)).rejects.toThrow('non è un foglio Excel');
    await expect(apri(join(cartella, 'non-c-e.xlsx'))).rejects.toThrow('non c\'è più');
  });
  it('un foglio senza nessuna colonna del modello non ha righe da normalizzare', async () => {
    const p = await foglio('altro-modello.xlsx', [{ A: '1', B: '2' }], ['A', 'B']);
    await expect(apri(p)).rejects.toThrow('non ha righe con le colonne del modello');
  });
  it('5000 righe si normalizzano e si salvano in meno di 20 secondi', async () => {
    const p = await foglio('grande.xlsx', semplici(5000)); const t0 = Date.now();
    const { stato, riepilogo } = await apri(p);
    await salva(stato, { passi: {}, mano: {} }, join(cartella, 'grande-corretto.xlsx'));
    expect(riepilogo.righe).toBe(5000);
    expect(riepilogo.elenco.schede).toHaveLength(5000);   // l'elenco non si tronca
    expect(riepilogo.elenco.totali.buste).toBe(500);
    expect(Date.now() - t0).toBeLessThan(20000);
  });
});

describe('salva', () => {
  it('scrive il foglio con il registro delle modifiche e l\'elenco da correggere', async () => {
    const p = await foglio('da-salvare.xlsx', semplici(3));
    const { stato } = await apri(p);
    const dest = join(cartella, 'corretto.xlsx');
    const c = await salva(stato, { passi: {}, mano: {} }, dest);
    expect(c.file).toBe(dest);
    expect(await nomiFogli(dest)).toEqual(['Leggi qui', 'Foglio', 'Registro modifiche', 'Da correggere']);
    expect((await leggiFoglio(dest)).righe).toHaveLength(3);
    expect(c.modifiche).toBeGreaterThan(0);   // almeno gli spazi di Titolo
  });
  it('aggiunge .xlsx se manca', async () => {
    const { stato } = await apri(await foglio('senza-estensione.xlsx', semplici(1)));
    expect((await salva(stato, undefined, join(cartella, 'nome-senza'))).file).toBe(join(cartella, 'nome-senza.xlsx'));
  });
  it('non sovrascrive mai il foglio di partenza', async () => {
    const p = await foglio('originale.xlsx', semplici(2));
    const { stato } = await apri(p);
    await expect(salva(stato, {}, p)).rejects.toThrow('Il foglio di partenza non si sovrascrive');
    await expect(salva(stato, {}, p.replace('.xlsx', '.XLSX'))).rejects.toThrow('non si sovrascrive');
    expect((await leggiFoglio(p)).righe[0]?.Titolo).toBe('  Atti  contro Mario Rossi 0 ');   // intatto
  });
  it('non lascia altro sul disco che i file scelti: nessun database, nessuna cartella', async () => {
    const dentro = mkdtempSync(join(tmpdir(), 'trama-norm-solo-'));
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Foglio'); ws.addRow([...COLONNE]); ws.addRow(COLONNE.map(c => semplici(1)[0]![c] ?? ''));
    const p = join(dentro, 'in.xlsx'); await wb.xlsx.writeFile(p);
    const { stato } = await apri(p); await salva(stato, {}, join(dentro, 'out.xlsx'));
    expect(readdirSync(dentro).sort()).toEqual(['in.xlsx', 'out.xlsx']);
    rmSync(dentro, { recursive: true, force: true });
  });
});
