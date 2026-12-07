// What the VIBE page may ask of the desktop app (nothing else from Node or Electron).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vibeDesktop', {
  platform: process.platform,
  /** Ready to move the mouse and keyboard for remote control? */
  remoteHello: () => ipcRenderer.invoke('remote:hello'),
  /** One input from the person you allowed (pointer 0..1, buttons, wheel, keys, text). */
  remoteSend: (m) => ipcRenderer.send('remote:send', m),
  /** What is being shared: a whole screen or a window. */
  remoteShared: () => ipcRenderer.invoke('remote:shared'),
  /** Tests only. */
  remoteState: () => ipcRenderer.invoke('remote:state'),
});
