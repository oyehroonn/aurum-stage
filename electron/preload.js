const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aurum', {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('settings:get'),
  getTrack: () => ipcRenderer.invoke('track:get'),
  patch: (p) => ipcRenderer.send('settings:patch', p),
  action: (name, arg) => ipcRenderer.invoke('action', name, arg),
  on: (ch, cb) => {
    if (
      [
        'settings',
        'player',
        'features',
        'track',
        'clock',
        'engine:status',
        'identify',
        'notice',
        'edgeStatus',
      ].includes(ch)
    ) {
      ipcRenderer.on(ch, (_e, data) => cb(data));
    }
  },
  emit: (ch, d) => ipcRenderer.send('emit', ch, d),
  sendFeatures: (f) => ipcRenderer.send('features', f),
});
