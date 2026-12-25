import { contextBridge, ipcRenderer } from 'electron';
const OK = /^(settings|project|doc|snapshot|dict|export|import|plugins|ai|win|tasks|yt|app|files):[\w-]+$/;
contextBridge.exposeInMainWorld('api', {
  invoke: async (ch: string, ...a: unknown[]) => {
    if (!OK.test(ch)) throw new Error(`Blocked channel ${ch}`);
    const r = await ipcRenderer.invoke(ch, ...a);
    if (r && r.__error) throw new Error(r.__error);
    return r;
  },
  on: (ch: string, cb: (...a: unknown[]) => void) => { if (OK.test(ch)) ipcRenderer.on(ch, (_e, ...a) => cb(...a)); },
});
