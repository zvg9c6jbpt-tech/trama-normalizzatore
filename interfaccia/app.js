// Trama Normalizzatore: la pagina. Sceglie il foglio, apre la Revisione (modulo condiviso) e dice quando il foglio corretto è salvato.
const $ = id => document.getElementById(id);
const T = window.trama;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bollo = (tipo, testo, n) => `<span class="bollo bollo--${tipo}">${n !== undefined ? `<b>${n}</b>` : ''}${esc(testo)}</span>`;
const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;

// Esito di un'azione: una riga di testo. Il bollo è riservato agli stati delle schede, non alle conferme.
let chiudiMessaggio;
const messaggio = (t, errore, fisso) => { const m = $('messaggio'); m.className = errore ? 'errore' : ''; m.textContent = t || ''; m.title = t ? 'Clic per chiudere' : ''; clearTimeout(chiudiMessaggio); if (t && !errore && !fisso) chiudiMessaggio = setTimeout(() => { if (m.textContent === t) m.textContent = ''; }, 7000); };
$('messaggio').onclick = () => messaggio('');
// Gli errori del processo principale arrivano con un prefisso tecnico di Electron: all'utente va la frase sola.
const frase = m => String(m ?? '').replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
const guarda = f => async (...a) => { try { await f(...a); } catch (e) { messaggio(frase(e.message), true); } };
const tabella = (intest, righe) => `<div class="scroll"><table><thead><tr>${intest.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${righe.join('')}</tbody></table></div>`;
const passo = n => document.querySelectorAll('.passi li').forEach(li => { const k = Number(li.dataset.passo); li.className = k < n ? 'fatto' : k === n ? 'attivo' : ''; });

Revisione.init({ $, T, esc, bollo, messaggio, guarda, passo, attiva: () => !$('p-revisione').hidden });

// L'intestazione della Revisione: di che foglio si tratta, quante righe, quali restano fuori e quali colonne non sono del modello.
function intestazione(r) {
  const parla = r.origine.fondi.map(d => `${esc(d.fondo)} · ${esc(d.archivio)} (${d.righe})`).join('; ');
  const fuori = r.respinte.length ? ` <button type="button" class="link" id="r-fuori" aria-expanded="false" aria-controls="r-fuori-elenco">${plurale(r.respinte.length, 'riga fuori', 'righe fuori')}</button>` : '';
  const colonne = r.sconosciute.length ? ` <button type="button" class="link" id="r-colonne" aria-expanded="false" aria-controls="r-colonne-elenco">${plurale(r.sconosciute.length, 'colonna fuori dal modello', 'colonne fuori dal modello')}</button>` : '';
  return `<div class="dest"><strong class="dato">${esc(r.nome)}</strong>${parla ? `<br><strong>Il foglio parla di:</strong> ${parla}.` : ''}</div>
    <p class="nota">${plurale(r.righe, 'riga letta', 'righe lette')}.${fuori}${colonne}</p>
    ${ContenutoFoglio.html(r.elenco, { esc, bollo })}
    ${r.sconosciute.length ? `<p id="r-colonne-elenco" class="nota r-fuori" hidden>Non entrano nel foglio corretto, restano solo nel foglio di partenza: <strong>${r.sconosciute.map(esc).join(', ')}</strong>.</p>` : ''}
    <div id="r-fuori-elenco" class="r-fuori" hidden><p class="nota">Righe che non entrano nel foglio corretto, con il motivo: il motivo sta nel suo foglio «Da correggere».</p>${tabella(['Riga', 'Motivo'], r.respinte.map(x => `<tr><td class="mono">${x.riga}</td><td class="libero">${esc(x.motivo)}</td></tr>`))}</div>`;
}

$('scegli').onclick = guarda(async () => {
  const nome = await T.scegliFoglio(); if (!nome) return;
  messaggio('Normalizzo…');
  const r = await T.normalizza(nome);
  messaggio('');
  Revisione.mostra(r, {
    intestazione: intestazione(r),
    pulito: { testo: 'Scarica file normalizzato', titolo: 'Salva il foglio con tutte le correzioni già applicate' },
    ricomincia: 'Scegli un altro foglio',
    dopoSalva: () => passo(3),
  });
});

// ── Lingua dell'interfaccia: l'italiano è l'originale, l'inglese traduce lo schermo (non i fogli). La scelta si ricorda. ──
const CHIAVE_LINGUA = 'trama.lingua';
const linguaSalvata = () => { try { return localStorage.getItem(CHIAVE_LINGUA) === 'en' ? 'en' : 'it'; } catch { return 'it'; } };
const cambiaLingua = async lingua => {
  try { await Traduci.imposta(lingua); } catch (e) { messaggio(frase(e.message), true); return; }
  $('inglese').setAttribute('aria-pressed', String(lingua === 'en'));
  try { localStorage.setItem(CHIAVE_LINGUA, lingua); } catch { /* ricordare la scelta è una comodità */ }
};
$('inglese').onclick = () => cambiaLingua($('inglese').getAttribute('aria-pressed') === 'true' ? 'it' : 'en');
if (linguaSalvata() === 'en') cambiaLingua('en');
