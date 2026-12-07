const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('picker', {
  onList: (fn) => ipcRenderer.on('picker:list', (_e, list) => fn(list)),
  choose: (id) => ipcRenderer.send('picker:choose', id),
});
