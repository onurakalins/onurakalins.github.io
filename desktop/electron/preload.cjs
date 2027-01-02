const { contextBridge, ipcRenderer } = require('electron')
const call = name => async (...a) => {
  const r = await ipcRenderer.invoke(name, ...a)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
contextBridge.exposeInMainWorld('yaprak', {
  load: call('load'), save: call('save'), pull: call('pull'),
  logPut: call('log:put'), logList: call('log:list'),
  setSecret: call('secret:set'), hasSecret: call('secret:has'),
  serverInfo: call('server:info'), serverSet: call('server:set'), serverRotate: call('server:rotate'),
  inboxList: call('inbox:list'), inboxRemove: call('inbox:remove'), inboxPut: call('inbox:put'),
  saveFile: call('file:save'), pdf: call('pdf'),
  bgInfo: call('bg:info'), bgSet: call('bg:set'), bgStatus: call('bg:status'), notify: call('notify'), lang: call('lang'),
  updateInfo: call('update:info'), updateCheck: call('update:check'), updateInstall: call('update:install'),
  auth: Object.fromEntries(['state', 'setup', 'login', 'logout', 'password', 'recover', 'list', 'save', 'remove', 'newRecovery', 'loginCode', 'forgot', 'forgotCheck', 'forgotDone', 'emailStart', 'emailDone', 'twoStep'].map(n => [n, call(`auth:${n}`)])),
  cloudInfo: call('cloud:info'), cloudMove: call('cloud:move'), cloudConnect: call('cloud:connect'), cloudDisconnect: call('cloud:disconnect'),
  forms: Object.fromEntries(['list', 'connect', 'disconnect', 'send', 'link', 'open', 'check', 'seen', 'remove', 'mail', 'apiSave', 'apiShow', 'apiRemove', 'apiTry', 'sample'].map(n => [n, call(`forms:${n}`)])),
  dataInfo: call('data:info'), dataTurn: call('data:turn'), dataList: call('data:list'), dataBase: call('data:base'), dataBaseSave: call('data:baseSave'), dataSync: call('data:sync'), dataLog: call('data:log'), dataLogList: call('data:logList'), dataRemove: call('data:remove'),
  onForms: cb => { ipcRenderer.on('forms', (e, n) => cb(n)) },
  sampleStart: call('sample:start'),
  mailGet: call('mail:get'), mailSave: call('mail:save'), mailClear: call('mail:clear'),
  onLock: cb => { ipcRenderer.on('lock', () => cb()) },
  onUpdate: cb => { const f = (e, pct) => cb(pct); ipcRenderer.on('update', f); return () => ipcRenderer.off('update', f) },
  onGoto: cb => { ipcRenderer.on('goto', (e, page) => cb(page)) },
  onInbox: cb => { const f = () => cb(); ipcRenderer.on('inbox', f); return () => ipcRenderer.off('inbox', f) },
  onFlush: cb => ipcRenderer.on('flush', async () => { try { await cb() } finally { ipcRenderer.send('flushed') } }),
})
