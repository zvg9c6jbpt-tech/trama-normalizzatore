// Trama Normalizzatore: la finestra. Legge un foglio Excel, lo fa rivedere a spunte e salva quello corretto.
// Non ha database né cartelle sue: l'unico file che scrive è quello che l'utente sceglie nel dialogo di salvataggio.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { apri, salva, type Stato } from './sessione.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const cartellaUi = 'interfaccia';
let scelto: string | null = null;   // il foglio scelto nel dialogo: l'unico che `normalizza` legge
let stato: Stato | null = null;

// Solo la nostra pagina può chiamare il ponte: un file trascinato nella finestra o una pagina aperta altrove non passa.
const paginaNostra = () => pathToFileURL(join(radice, cartellaUi, 'index.html')).href;
const gestisci: typeof ipcMain.handle = (canale, f) => ipcMain.handle(canale, (e, ...a) => {
  if (e.senderFrame?.url !== paginaNostra()) throw new Error('Chiamata non consentita');
  return f(e, ...a);
});

function registraPonte(): void {
  // I dizionari dell'inglese: la pagina non può leggere file da sola (CSP e sandbox), glieli passa il processo principale.
  gestisci('dizionario-en', async () => ['condiviso/trama-en.json', 'condiviso/trama-en-ts.json', 'condiviso/trama-en-contenuto.json', 'trama-en-normalizzatore.json']
    .map(f => JSON.parse(readFileSync(join(radice, cartellaUi, f), 'utf8')) as unknown));
  gestisci('scegli-foglio', async () => {
    const r = await dialog.showOpenDialog({ title: 'Scegli il foglio', filters: [{ name: 'Foglio Excel', extensions: ['xlsx'] }], properties: ['openFile'] });
    scelto = r.canceled ? null : r.filePaths[0] ?? null;
    return scelto;
  });
  gestisci('normalizza', async () => {
    if (!scelto) throw new Error('Scegli prima il foglio');
    stato = null;
    const r = await apri(scelto);
    stato = r.stato;
    return r.riepilogo;
  });
  gestisci('esporta', async (_e, decisioni: unknown) => {
    if (!stato) throw new Error('Niente da salvare: apri prima un foglio');
    const nome = basename(stato.percorso).replace(/\.xlsx$/i, '');
    const r = await dialog.showSaveDialog({ title: 'Salva il foglio corretto', defaultPath: join(dirname(stato.percorso), `${nome}-normalizzato.xlsx`), filters: [{ name: 'Foglio Excel', extensions: ['xlsx'] }] });
    if (r.canceled || !r.filePath) return null;
    return salva(stato, decisioni, r.filePath);
  });
}

async function provaDaRigaDiComando(percorso: string): Promise<void> {
  // Collaudo senza finestra: `electron . --prova foglio.xlsx` legge, normalizza e stampa i conti, poi esce.
  const { riepilogo } = await apri(percorso);
  console.log(JSON.stringify({ righe: riepilogo.righe, respinte: riepilogo.respinte.length, voci: riepilogo.voci.length }));
}

app.whenReady().then(async () => {
  const i = process.argv.indexOf('--prova');
  if (i >= 0) { try { await provaDaRigaDiComando(process.argv[i + 1]!); app.exit(0); } catch (e) { console.error(e); app.exit(1); } return; }
  registraPonte();
  const finestra = new BrowserWindow({ width: 1180, height: 800, title: 'Trama Normalizzatore', webPreferences: { preload: join(radice, cartellaUi, 'ponte.cjs'), contextIsolation: true, sandbox: true } });
  // La finestra non naviga altrove e non ne apre altre: un file trascinato sopra non diventa la pagina.
  finestra.webContents.on('will-navigate', e => e.preventDefault());
  finestra.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await finestra.loadFile(join(radice, cartellaUi, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
