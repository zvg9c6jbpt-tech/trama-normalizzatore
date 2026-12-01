// La sessione del Normalizzatore: apre un foglio, lo normalizza, salva quello corretto. Niente Electron, niente database:
// l'unica cosa che l'app scrive è il file di destinazione scelto dall'utente.
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { leggiFoglio, normalizzaFoglio, scriviFoglio, type Riga } from 'trama-nucleo/foglio/foglio.js';
import { elencoDelFoglio, type ElencoFoglio } from 'trama-nucleo/foglio/elenco.js';
import { ricalcolaConAvvisi } from 'trama-nucleo/foglio/ricalcolo.js';
import { listaLuoghi } from 'trama-nucleo/motore/dati.js';
import { ListaDeiLuoghi } from 'trama-nucleo/motore/luoghi.js';
import type { Contesto } from 'trama-nucleo/motore/normalizza.js';
import { origineFoglio, type OrigineFoglio } from 'trama-nucleo/motore/origine.js';
import { contaMancanze, daAvviso, difformita } from 'trama-nucleo/motore/difformita.js';
import { leggiDecisioni, vociDiRevisione, type Voce } from 'trama-nucleo/motore/revisione.js';

/** Lo stesso file, anche con un altro nome (maiuscole su un disco che non le distingue, collegamenti). */
const stessoFile = (a: string, b: string): boolean => {
  if (resolve(a) === resolve(b)) return true;
  if (!existsSync(a) || !existsSync(b)) return false;
  const x = statSync(a), y = statSync(b); return x.dev === y.dev && x.ino === y.ino;
};

export interface Stato { percorso: string; originali: Riga[]; numeri: number[]; ctx: Contesto; voci: Voce[] }
export interface Riepilogo {
  nome: string; righe: number;
  respinte: { riga: number; motivo: string }[];   // righe che non escono nel foglio pulito (il motivo sta in «Da correggere»)
  sconosciute: string[];                          // colonne fuori dal modello
  mancanze: number;                               // schede a cui manca un campo fondamentale (finiscono in «Da correggere»)
  voci: Voce[]; origine: OrigineFoglio;
  elenco: ElencoFoglio;                           // tutte le buste e tutte le schede lette, anche senza correzioni e anche quelle fuori
}
export interface Consegna { file: string; modifiche: number; daCorreggere: number; avvisi: { nonScattate: number; diverse: number } }

const ILLEGGIBILE = 'Il file non è un foglio Excel (.xlsx) leggibile: potrebbe essere danneggiato, di un altro formato o aperto in un altro programma.';

/** Legge e normalizza il foglio (tutte le correzioni possibili: da cui le voci della Revisione). */
export async function apri(percorso: string): Promise<{ stato: Stato; riepilogo: Riepilogo }> {
  if (!existsSync(percorso)) throw new Error('Il file non c\'è più: scegli di nuovo il foglio.');
  let f: Awaited<ReturnType<typeof leggiFoglio>>;
  try { f = await leggiFoglio(percorso); } catch { throw new Error(ILLEGGIBILE); }
  if (!f.righe.length) throw new Error('Il foglio non ha righe con le colonne del modello: la prima riga deve essere l\'intestazione.');
  const origine = origineFoglio(f.righe);
  // Nessun fondo e nessuna lista personale: valgono le regole e la lista dei luoghi distribuite col programma.
  const ctx: Contesto = { archivio: origine.archivio ?? undefined, fondo: origine.fondo ?? undefined, formatoSegnatura: origine.formatoSegnatura, regole: [], luoghi: new ListaDeiLuoghi(listaLuoghi()) };
  const righe = normalizzaFoglio(f.righe, ctx, f.numeri);
  const voci = vociDiRevisione(righe);
  return {
    stato: { percorso, originali: f.righe, numeri: f.numeri, ctx, voci },
    riepilogo: { nome: percorso.split(/[\\/]/).pop() ?? percorso, righe: righe.length, respinte: righe.filter(r => r.respinta).map(r => ({ riga: r.numero, motivo: r.respinta! })), sconosciute: f.sconosciute, voci, mancanze: contaMancanze(righe), origine, elenco: elencoDelFoglio(righe) },
  };
}

/** Scrive il foglio corretto secondo le decisioni, con «Registro modifiche» e «Da correggere». Mai sopra il foglio di partenza. */
export async function salva(stato: Stato, decisioni: unknown, destinazione: string): Promise<Consegna> {
  const file = /\.xlsx$/i.test(destinazione) ? destinazione : `${destinazione}.xlsx`;
  if (stessoFile(file, stato.percorso)) throw new Error('Il foglio di partenza non si sovrascrive: scegli un altro nome.');
  const d = leggiDecisioni(decisioni);
  // L'elenco delle difformità nasce dal passaggio completo (tutto applicato); lo stato di ciascuna dalle decisioni.
  // Le correzioni accettate che non escono come l'elenco mostrava restano da validare nel foglio.
  const { righe, avvisi } = ricalcolaConAvvisi(stato, decisioni);
  const diff = [...difformita(normalizzaFoglio(stato.originali, stato.ctx, stato.numeri), d), ...avvisi.nonScattate.map(v => daAvviso(v, 'non scatta più')), ...avvisi.diverse.map(v => daAvviso(v, 'esce diversa dall\'elenco'))];
  const conti = await scriviFoglio(file, righe, diff);
  return { file, avvisi: { nonScattate: avvisi.nonScattate.length, diverse: avvisi.diverse.length }, ...conti };
}
