// La pagina e il processo principale del Normalizzatore: controlli sul testo dei file (Electron non si avvia nelle prove).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const radice = fileURLToPath(new URL('..', import.meta.url));
const leggi = (...p: string[]) => readFileSync(join(radice, ...p), 'utf8');
const html = leggi('interfaccia', 'index.html'), app = leggi('interfaccia', 'app.js'), ponte = leggi('interfaccia', 'ponte.cjs'), principale = leggi('src', 'principale.ts');
const dizionario = JSON.parse(leggi('interfaccia', 'trama-en-normalizzatore.json')) as { esatti: Record<string, string>; modelli: { re: string; en: string }[] };

describe('pagina', () => {
  it('parte vuota: il pannello del foglio è in vista e la Revisione è nascosta', () => {
    expect(html).toMatch(/id="p-foglio"/);
    expect(html).not.toMatch(/id="p-foglio"[^>]*hidden/);
    expect(html).toMatch(/id="p-revisione"[^>]*hidden/);
    expect(html).toContain('Scegli il foglio');
  });
  it('la politica dei contenuti non ammette script né stili in linea', () => {
    expect(html).toContain("default-src 'self'; style-src 'self'");
    expect(html).not.toMatch(/unsafe-inline/);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
    expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
  });
  it('carica la Revisione condivisa prima dell\'app, e la logica delle spunte prima della Revisione', () => {
    const ordine = ['condiviso/revisione-stato.js', 'condiviso/revisione-lettura.js', 'condiviso/revisione-gruppi.js', 'condiviso/contenuto-foglio.js', 'condiviso/revisione.js', 'condiviso/traduci.js', 'app.js'].map(s => html.indexOf(`src="${s}"`));
    expect(ordine.every(i => i >= 0)).toBe(true);
    expect([...ordine].sort((a, b) => a - b)).toEqual(ordine);
  });
  it('non sa nulla di archivio, fondi o importazione', () => {
    expect(app).not.toMatch(/T\.(importa|fondi|qualita|schede|scheda|recap)/);
    expect(html).not.toMatch(/Importa|id="(sez-|sel-)/);
  });
  it('mostra la frase dell\'errore, senza il prefisso tecnico di Electron', () => {
    expect(app).toContain("Error invoking remote method");
    expect(app).toContain('guarda = f =>');
  });
});

describe('processo principale', () => {
  it('non ha database né cartelle sue: nessun import dell\'archivio, nessuna scrittura diretta', () => {
    expect(principale).not.toMatch(/trama-nucleo\/archivio\//);
    expect(principale).not.toMatch(/apriDb|writeFileSync|mkdirSync|copyFileSync|getPath\(/);
  });
  it('la finestra è isolata, in sandbox, e risponde solo alla sua pagina', () => {
    expect(principale).toContain('contextIsolation: true'); expect(principale).toContain('sandbox: true');
    expect(principale).toContain('paginaNostra()'); expect(principale).toContain("will-navigate");
  });
  it('i canali del ponte sono quelli registrati dal processo principale', () => {
    const delPonte = [...ponte.matchAll(/v\('([a-z-]+)'\)/g)].map(m => m[1]).sort();
    const registrati = [...principale.matchAll(/gestisci\('([a-z-]+)'/g)].map(m => m[1]).sort();
    expect(delPonte).toEqual(registrati);
    expect(registrati).toEqual(['dizionario-en', 'esporta', 'normalizza', 'scegli-foglio']);
  });
  it('legge i dizionari inglesi che esistono davvero', () => {
    for (const f of ['condiviso/trama-en.json', 'condiviso/trama-en-ts.json', 'condiviso/trama-en-contenuto.json', 'trama-en-normalizzatore.json']) expect(principale).toContain(f);
    expect(html).toContain('condiviso/contenuto-foglio.css');
    expect(html).toContain('condiviso/revisione.css');
    const css = readFileSync(join(radice, 'interfaccia', 'condiviso', 'revisione.css'), 'utf8');
    for (const c of ['.r-gr', '.r-sw-b', '.r-gr-stato', '.esito-applica', '.esito-attesa', '.r-conferma-tutti']) expect(css, c).toContain(c);
    expect(css).not.toMatch(/style=|<script|@import|url\(http/);   // la CSP non ammette altro che file propri
  });
});

describe('inglese', () => {
  it('ogni modello è un\'espressione valida e riconosce la sua frase', () => {
    const esempi: [string, string][] = [['5 righe lette.', '5 rows read.'], ['1 riga letta.', '1 row read.'], ['3 righe fuori', '3 rows left out'], ['1 riga fuori', '1 row left out'],
      ['2 colonne fuori dal modello', '2 columns outside the model'], ['1 colonna fuori dal modello', '1 column outside the model']];
    for (const [it, en] of esempi) {
      const m = dizionario.modelli.find(x => new RegExp(x.re).test(it));
      expect(m, it).toBeTruthy();
      const g = it.match(new RegExp(m!.re))!;
      expect(m!.en.replace(/\$(\d)/g, (_, n) => g[+n] ?? ''), it).toBe(en);
    }
  });
  it('i testi fissi della pagina e i messaggi della sessione hanno la loro traduzione', () => {
    for (const t of ['Normalizza un foglio', 'Normalizzo…', 'Scarica file normalizzato', 'Il foglio di partenza non si sovrascrive: scegli un altro nome.', "Il file non c'è più: scegli di nuovo il foglio."]) expect(dizionario.esatti[t], t).toBeTruthy();
  });
});
