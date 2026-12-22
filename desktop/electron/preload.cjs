const { contextBridge, ipcRenderer } = require('electron')
const call = name => async (...a) => {
  const r = await ipcRenderer.invoke(name, ...a)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
contextBridge.exposeInMainWorld('yaprak', {
  load: call('load'), save: call('save'), pull: call('pull'),
  setSecret: call('secret:set'), hasSecret: call('secret:has'),
  serverInfo: call('server:info'), serverSet: call('server:set'), serverRotate: call('server:rotate'),
  inboxList: call('inbox:list'), inboxRemove: call('inbox:remove'), inboxPut: call('inbox:put'),
  saveFile: call('file:save'), pdf: call('pdf'),
  bgInfo: call('bg:info'), bgSet: call('bg:set'), bgStatus: call('bg:status'), notify: call('notify'),
  onGoto: cb => { ipcRenderer.on('goto', (e, page) => cb(page)) },
  onInbox: cb => { const f = () => cb(); ipcRenderer.on('inbox', f); return () => ipcRenderer.off('inbox', f) },
  onFlush: cb => ipcRenderer.on('flush', async () => { try { await cb() } finally { ipcRenderer.send('flushed') } }),
})
