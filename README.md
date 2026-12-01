# Trama Normalizzatore

Prende un foglio Excel di descrizione archivistica nel modello a 28 colonne, lo confronta con le regole di normalizzazione (D1-D36) e ti lascia decidere, correzione per correzione, che cosa applicare. Il risultato è un foglio nuovo, con il registro di ogni modifica e l'elenco di ciò che resta da correggere a mano.

*Normalises an Excel sheet of archival description against a fixed rule set, lets you tick each correction, and saves a new sheet with a change log. Interface in Italian, with an English switch.*

## A chi serve
A chi ha un foglio di schede di un fondo (anche scritto da altri) e vuole renderlo uniforme prima di usarlo, senza installare né gestire un archivio.

## Come si usa
1. Scegli il foglio (`.xlsx`). Non serve nessun archivio né nessun fondo.
2. Rivedi. Le correzioni sono in quattro gruppi, ognuno con il suo conto e una frase che lo spiega: «Da confermare» (cambiano il contenuto della cella: non succede nulla finché non le accetti), «Da decidere» (il programma non sa come risolvere: scrivi tu il testo o lasci la cella com'è), «Di forma» (spazi, apostrofi, maiuscole: già spuntate) e «Nel foglio originale» (da correggere nel tuo foglio). Ogni riga mostra il testo di prima e quello di dopo, e dice che cosa succederà. In basso una frase riassume che cosa succede se salvi ora. I filtri per campo, problema e busta stanno in un riquadro che si apre a richiesta; ↑ ↓ per spostarsi, A per spuntare, ⌘Z per annullare.
3. Salva il foglio corretto. Escono quattro fogli: «Leggi qui», «Foglio» (le schede corrette), «Registro modifiche» (prima, dopo e regola per ogni cella cambiata) e «Da correggere» (ciò che va sistemato nel foglio originale).

## Che cosa non fa
- Non tocca il foglio di partenza: non si può nemmeno salvare sopra di esso.
- Non scrive altro che il file che scegli: nessun database, nessuna cartella sua.
- Le colonne fuori dal modello restano solo nel foglio di partenza: nel foglio corretto non ci sono, e la pagina te lo dice.
- Le righe che non si possono normalizzare non entrano nel foglio corretto: compaiono in «Da correggere» con il motivo.

## Prove
```
npm install
npm run compila
npm run prova
```
Le prove aprono la pagina vera in un DOM simulato, scelgono un foglio, lo rivedono, lo salvano e controllano il file scritto. Per avviare l'app: `npx electron .`.

## Pacchetto
`npm run pacchetto:mac` produce uno zip per Mac con Apple Silicon (senza firma). Altri sistemi non sono stati provati.

Usa [`trama-nucleo`](https://github.com/zvg9c6jbpt-tech/trama-nucleo) per le regole e la lettura dei fogli. Licenza MIT.
