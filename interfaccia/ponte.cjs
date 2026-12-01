const { contextBridge, ipcRenderer } = require('electron');
const v = canale => (...a) => ipcRenderer.invoke(canale, ...a);
contextBridge.exposeInMainWorld('trama', {
  nativo: true,
  dizionarioEn: v('dizionario-en'),
  scegliFoglio: v('scegli-foglio'), normalizza: v('normalizza'), esporta: v('esporta'),
});
