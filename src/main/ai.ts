import type { Settings } from '../shared/types';
export interface AskInput { system: string; prompt: string }
/** One request, no history, nothing sent unless the assistant is switched on in Settings. */
export async function ask(cfg: Settings['ai'], key: string, inp: AskInput, signal?: AbortSignal): Promise<string> {
  if (!cfg.enabled) throw new Error('The AI assistant is switched off in Settings.');
  const base = cfg.url.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) throw new Error('The assistant address must start with http:// or https://');
  if (cfg.provider !== 'ollama' && !key && !/\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('Add an API key in Settings first.');
  const messages = [{ role: 'user', content: inp.prompt }]; const sys = { role: 'system', content: inp.system };
  const [url, headers, body]: [string, Record<string, string>, unknown] =
    cfg.provider === 'ollama' ? [`${base}/api/chat`, {}, { model: cfg.model, stream: false, messages: [sys, ...messages] }]
      : cfg.provider === 'anthropic' ? [`${base.replace(/\/v1$/, '')}/v1/messages`, { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, { model: cfg.model, max_tokens: 16000, system: inp.system, messages }]
        : [`${base}/chat/completions`, key ? { authorization: `Bearer ${key}` } : {}, { model: cfg.model, messages: [sys, ...messages] }];
  let r: Response;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal }); }
  catch (e: any) {
    if (e.name === 'AbortError' || e.name === 'TimeoutError') throw new Error('Stopped, or no answer in time.');
    throw new Error(cfg.provider === 'ollama' ? `Couldn\u2019t reach Ollama at ${base}. Is it running?` : `Couldn\u2019t reach ${base}.`);
  }
  const raw = await r.text(); let j: any = null; try { j = JSON.parse(raw); } catch { /* reported below */ }
  if (!r.ok || !j) throw new Error(`The assistant answered ${r.status}: ${j?.error?.message ?? j?.error ?? (raw.slice(0, 200) || 'no details')}`);
  if (j.stop_reason === 'refusal') throw new Error('The model declined this request.');
  const text: string = cfg.provider === 'ollama' ? j.message?.content : cfg.provider === 'anthropic' ? (j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('') : j.choices?.[0]?.message?.content;
  const out = (text ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!out) throw new Error('The model sent back an empty answer.');
  return out;
}
