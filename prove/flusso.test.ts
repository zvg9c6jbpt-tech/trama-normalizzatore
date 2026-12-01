// Il flusso intero della pagina, senza finestre: la pagina vera (HTML, Revisione condivisa, app.js) in un DOM simulato,
// con il ponte collegato alla sessione vera. Si sceglie un foglio, si rivede, si salva, si controlla il file scritto.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { JSDOM } from 'jsdom';
import ExcelJS from 'exceljs';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLONNE } from 'trama-nucleo/motore/colonne.js';
import { apri, salva, type Stato } from '../src/sessione.js';

const radice = fileURLToPath(new URL('..', import.meta.url));
const cartella = mkdtempSync(join(tmpdir(), 'trama-flusso-'));
afterAll(() => rmSync(cartella, { recursive: true, force: true }));
const attendi = async (f: () => boolean, ms = 15000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('Tempo scaduto'); await new Promise(r => setTimeout(r, 25)); } };

async function creaFoglio(): Promise<string> {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Foglio'); ws.addRow([...COLONNE, 'Colonna mia']);
  const righe = [
    { Segnatura: 'b. 1, fasc. 1', Titolo: '  Atti  contro Mario Rossi ', 'Estremi cronologici': '1650' },
    { Segnatura: 'b. 1, fasc. 2', Titolo: 'Processo', 'Estremi cronologici': '1651', 'Colonna mia': 'nota' },
    { Segnatura: 'b. 1, fasc. 3', Titolo: 'Lettere', 'Estremi cronologici': 's.d.' },
    { Segnatura: 'b. 2, fasc. 1', Titolo: 'Altre carte', 'Luoghi citati o indicizzati': 'Napoli|Tunisi', 'Persone citate o indicizzate': 'Savoia Carlo Emanuele I di' },
    { Segnatura: 'b. 12A, fasc. 2', Titolo: 'Segnatura non ammessa' },
  ] as Record<string, string>[];
  for (const r of righe) ws.addRow([...COLONNE, 'Colonna mia'].map(c => r[c] ?? ''));
  const p = join(cartella, 'in.xlsx'); await wb.xlsx.writeFile(p); return p;
}

let dom: JSDOM, doc: Document, stato: Stato | null = null, ingresso = '', uscita = '';
const $ = (id: string) => doc.getElementById(id) as HTMLElement;

beforeAll(async () => {
  ingresso = await creaFoglio(); uscita = join(cartella, 'out.xlsx');
  const dizionari = ['condiviso/trama-en.json', 'condiviso/trama-en-ts.json', 'condiviso/trama-en-contenuto.json', 'trama-en-normalizzatore.json'].map(f => JSON.parse(readFileSync(join(radice, 'interfaccia', f), 'utf8')));
  dom = await JSDOM.fromFile(join(radice, 'interfaccia', 'index.html'), {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(w) {
      const win = w as unknown as Record<string, unknown>;
      win.CSS = { escape: (s: string) => String(s).replace(/[^\w-]/g, c => `\\${c}`) };
      (w.Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = function (this: Element) { ((win.scorsi ??= []) as string[]).push(this.id); };
      win.confirm = () => true;
      win.trama = {
        nativo: true, dizionarioEn: async () => dizionari,
        scegliFoglio: async () => ingresso,
        normalizza: async () => { const r = await apri(ingresso); stato = r.stato; return r.riepilogo; },
        esporta: async (d: unknown) => salva(stato!, d, uscita),
      };
    },
  });
  doc = dom.window.document;
  // `const` di primo livello non diventa proprietà di window: si guarda con eval.
  await attendi(() => dom.window.eval('typeof Traduci !== "undefined" && typeof Revisione !== "undefined"') === true && !!$('scegli')?.onclick);
});
afterAll(() => dom?.window.close());

describe('flusso della pagina', () => {
  it('parte vuota', () => {
    expect($('p-foglio').hidden).toBe(false);
    expect($('p-revisione').hidden).toBe(true);
    expect(doc.querySelector('.passi li.attivo')?.textContent).toContain('Foglio');
  });
  it('scegliendo il foglio compare la Revisione, con le righe lette e la colonna fuori dal modello', async () => {
    $('scegli').click();
    await attendi(() => !$('p-revisione').hidden && !!$('r-elenco')?.children.length);
    expect($('p-foglio').hidden).toBe(true);
    expect(doc.querySelector('.passi li.attivo')?.textContent).toContain('Revisione');
    expect($('p-revisione').textContent).toContain('5 righe lette.');
    expect($('r-colonne').textContent).toBe('1 colonna fuori dal modello');
    expect($('p-revisione').textContent).toContain('Colonna mia');
    expect($('esporta').textContent).toBe('Salva il foglio corretto');
    expect($('scarica-pulito').textContent).toBe('Scarica file normalizzato');
    expect(doc.getElementById('importa')).toBeNull();   // niente importazione in questa app
  });

  describe('la revisione si legge senza conoscere il programma', () => {
    const gr = () => [...doc.querySelectorAll('#r-elenco li.r-gr')] as HTMLElement[];
    const sezioni = () => [...doc.querySelectorAll('#r-elenco h3, #r-elenco summary')].map(e => e.firstChild!.textContent!.trim());
    const pos = (li: HTMLElement, k: string) => li.querySelector(`[data-pos="${k}"]`) as HTMLButtonElement;
    const stato = (li: HTMLElement) => li.querySelector('.r-gr-stato')!.textContent;

    it('si apre sul titolo e dice a parole che cosa fare', () => {
      expect(((dom.window as unknown as { scorsi: string[] }).scorsi ?? [])).toContain('r-titolo');
      expect($('r-spiega').textContent).toContain('Per ogni cambiamento scegli se applicare la regola o lasciare le cose come stanno.');
      expect($('r-guida').textContent).toBe('Comincia dal primo');
    });
    it('le sezioni hanno nomi piani; niente colonne, filtri, selezione o ordine', () => {
      expect(sezioni()).toEqual(expect.arrayContaining(['Da decidere', 'Correzioni apportate', 'Da correggere nel tuo foglio']));
      for (const id of ['r-lato', 'r-filtri-box', 'r-gruppi', 'r-dettaglio', 'r-ordine', 'r-sel-tutte']) expect(doc.getElementById(id), id).toBeNull();
    });
    it('all\'inizio nulla è scelto, «Salva» è spento e la barra dice cosa manca', () => {
      expect(gr().length).toBeGreaterThan(0);
      expect(gr().every(l => stato(l) === 'Da decidere')).toBe(true);   // le correzioni sicure sono già fatte: restano solo i dubbi
      expect(($('esporta') as HTMLButtonElement).disabled).toBe(true);
      expect($('r-mancano').textContent).toMatch(/^Manc(a|ano) \d+ cambiament[io] da (guardare|decidere)/);
    });
    it('un dubbio mostra «Nel tuo foglio» e «Perché» in parole, senza una regola finta', () => {
      const g = gr()[0]!;
      expect([...g.querySelectorAll('.r-et')].map(e => e.textContent)).toEqual(['Nel tuo foglio', 'Perché']);
      expect(doc.getElementById('p-revisione')!.textContent).not.toMatch(/valida|vidimat|tracciat|respint|Diventa/i);
    });
    it('«Comincia dal primo» e le scelte portano al fondo: «Salva» si accende e il conto lo dice', () => {
      $('r-guida').click();
      for (let i = 0; i < 20 && !$('r-guida').hidden; i++) {
        const att = gr().find(l => l.classList.contains('attiva'))!;
        pos(att, 'lascia').click();
      }
      expect($('r-guida').hidden).toBe(true);
      expect(($('esporta') as HTMLButtonElement).disabled).toBe(false);
      expect($('r-mancano').textContent).toMatch(/^Hai guardato tutto\./);
    });
    it('«Da decidere» offre solo «Scrivo io» e «Lascia com\'è»', () => {
      const d = doc.querySelector('#r-s-decidere li.r-gr') as HTMLElement | null;
      if (d) expect([...d.querySelectorAll('[data-pos]')].map(b => (b as HTMLElement).dataset.pos)).toEqual(['scrivo', 'lascia']);
    });
    it('«Da correggere nel tuo foglio» non offre scelte: dice dove si trovano', () => {
      const f = doc.getElementById('r-s-foglio')!;
      expect(f.querySelector('button')).toBeNull();
      expect(f.textContent).toContain('li trovi nel foglio «Da correggere» del file salvato');
    });
    it('⌘Z annulla l\'ultima scelta', () => {
      doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }));
      expect(($('esporta') as HTMLButtonElement).disabled).toBe(true);
    });
    it('un cambiamento deciso a «Lascia com\'è» si legge a parole', () => {
      const id = gr()[0]!.dataset.gruppo!, g = () => doc.querySelector(`li[data-gruppo="${id}"]`) as HTMLElement;
      pos(g(), 'lascia').click();
      expect(stato(g())).toBe('Lasciata com\'era (scelta tua)');
    });
  });
  it('mostra TUTTE le buste e TUTTE le schede del foglio, anche quelle senza correzioni e quella che resta fuori', () => {
    const el = $('fg-elenco'); expect(el).not.toBeNull();
    const righe = [...el.querySelectorAll('tbody tr:not(.fg-gruppo)')];
    expect(righe).toHaveLength(5);                                                            // una riga per scheda letta
    expect(righe.map(r => r.children[0]!.textContent)).toEqual(['2', '3', '4', '5', '6']);     // i numeri di riga del foglio, nell'ordine
    expect(righe.map(r => r.children[2]!.textContent)).toContain('Lettere');                  // anche la scheda senza correzioni
    const gruppi = [...el.querySelectorAll('tr.fg-gruppo')].map(g => g.textContent!.replace(/\s+/g, ' ').trim());
    expect(gruppi).toHaveLength(3);                                                           // busta 1, busta 2 e le schede senza una busta leggibile
    expect(gruppi[0]).toMatch(/^Busta 1 3 schede/); expect(gruppi[1]).toMatch(/^Busta 2 1 scheda/); expect(gruppi[2]).toMatch(/^Senza busta 1 scheda 1 fuori/);
    const fuori = el.querySelector('tr.fg-fuori')!; expect(fuori.children[2]!.textContent).toBe('Segnatura non ammessa'); expect(fuori.children[4]!.textContent).toMatch(/Segnatura/);
    expect(el.querySelector('.fg-conti')!.textContent).toMatch(/3.*buste.*5.*schede.*1.*fuori/s);
  });
  it('salva il foglio corretto, avvisa e passa al terzo passo', async () => {
    $('esporta').click();
    await attendi(() => existsSync(uscita) && /Foglio salvato/.test($('messaggio').textContent ?? ''));
    expect($('messaggio').textContent).toContain(uscita);
    expect(doc.querySelector('.passi li.attivo')?.textContent).toContain('Salvato');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(uscita);
    expect(wb.worksheets.map(w => w.name)).toEqual(['Leggi qui', 'Foglio', 'Registro modifiche', 'Da correggere']);
    expect(wb.getWorksheet('Foglio')!.getRow(2).getCell(COLONNE.indexOf('Titolo') + 1).value).toBe('Atti contro Mario Rossi');   // la forma è corretta
    // il foglio di partenza è intatto
    const orig = new ExcelJS.Workbook(); await orig.xlsx.readFile(ingresso);
    expect(orig.getWorksheet('Foglio')!.getRow(2).getCell(COLONNE.indexOf('Titolo') + 1).value).toBe('  Atti  contro Mario Rossi ');
  });
  it('un errore del processo principale arriva come frase, senza il prefisso di Electron', async () => {
    (dom.window as unknown as { trama: { esporta: () => Promise<never> } }).trama.esporta = async () => { throw new Error("Error invoking remote method 'esporta': Error: Il foglio di partenza non si sovrascrive: scegli un altro nome."); };
    $('esporta').click();
    await attendi(() => /non si sovrascrive/.test($('messaggio').textContent ?? ''));
    expect($('messaggio').textContent).toBe('Il foglio di partenza non si sovrascrive: scegli un altro nome.');
    expect($('messaggio').className).toBe('errore');
  });
  it('con l\'inglese acceso traduce i testi della pagina', async () => {
    $('inglese').click();
    await attendi(() => $('inglese').getAttribute('aria-pressed') === 'true');
    await attendi(() => /Save the corrected sheet/.test($('p-revisione').textContent ?? ''));
    expect($('p-revisione').textContent).toContain('1 column outside the model');
    expect($('p-revisione').textContent).toContain('5 rows read.');
    expect($('fg-elenco').textContent).toContain('The records in the sheet');
    expect($('fg-elenco').textContent).toContain('Outcome');
    // la revisione a gruppi: sezioni, spiegazione, interruttore e conti si leggono in inglese
    expect($('r-titolo').textContent).toBe('Check the changes');
    expect([...doc.querySelectorAll('#r-elenco h3, #r-elenco summary')].map(e => e.firstChild!.textContent!.trim())).toEqual(expect.arrayContaining(['Corrections made']));
    expect($('r-guida').hidden || $('r-guida').textContent === 'Start with the first').toBe(true);
    expect($('r-mancano').textContent).toMatch(/^(You have looked at everything|\d+ changes? still)/);
    expect(doc.querySelector('.passi')?.textContent).toMatch(/Sheet.*Review.*Saved/s);
  });
  it('«Scegli un altro foglio» torna alla pagina vuota', async () => {
    $('ricomincia').click();
    await attendi(() => $('p-revisione').hidden);
    expect($('p-foglio').hidden).toBe(false);
    expect(doc.querySelector('.passi li.attivo')?.textContent).toContain('Sheet');
  });
});
