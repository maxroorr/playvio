const { contextBridge, ipcRenderer, webUtils } = require('electron');
let cb = () => {};
ipcRenderer.on('e', (_e, k, ...a) => cb(k, ...a));
contextBridge.exposeInMainWorld('plxHost', {
  call: (n, ...a) => ipcRenderer.invoke('c', n, ...a),
  on: f => { cb = f; },
  paths: files => [...files].map(f => webUtils.getPathForFile(f)).filter(Boolean)
});
