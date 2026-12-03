// Upozornění na mobil přes ntfy nebo Telegram.
export const NOTIFY_EVENTS = ['done', 'failed', 'found'];

export function ntfyTopicUrl(value) {
  let url; try { url = new URL(String(value).trim()); } catch { throw new Error('Zadej adresu ntfy včetně tématu, například https://ntfy.sh/moje-filmovna.'); }
  const topic = url.pathname.split('/').filter(Boolean).pop();
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !topic || !/^[\w-]{1,64}$/.test(topic)) throw new Error('Adresa ntfy musí být HTTP nebo HTTPS a končit názvem tématu, například https://ntfy.sh/moje-filmovna.');
  return url.href.replace(/\/$/, '');
}
export function telegramChat(value) {
  const chat = String(value ?? '').trim();
  if (!/^(-?\d{1,20}|@[A-Za-z0-9_]{5,32})$/.test(chat)) throw new Error('Chat ID Telegramu je číslo (třeba 123456789) nebo @název_kanálu.');
  return chat;
}
export function notifySettings(config = {}) {
  const n = config.notify || {};
  const events = Object.fromEntries(NOTIFY_EVENTS.map(e => [e, n.events?.[e] !== false]));
  return { kind: ['ntfy', 'telegram'].includes(n.kind) ? n.kind : '', ntfyUrl: n.ntfyUrl || '', telegramChat: n.telegramChat || '', events };
}

export class Notifier {
  constructor(store, fetcher = fetch) { this.store = store; this.fetcher = fetcher; }
  settings() { return notifySettings(this.store.get('config', {})); }
  configured() {
    const s = this.settings();
    return s.kind === 'ntfy' ? !!s.ntfyUrl : s.kind === 'telegram' ? !!(s.telegramChat && this.store.secret('telegramToken')) : false;
  }
  status() { return { configured: this.configured(), ...this.store.get('notifyStatus', { lastSent: null, error: '' }) }; }
  // event: done | failed | found | test. Chyby se jen zapíšou, stahování kvůli nim neselže.
  async send(event, { title, message, click }) {
    const s = this.settings();
    if (!this.configured() || (event !== 'test' && !s.events[event])) return { sent: false };
    try {
      let response;
      if (s.kind === 'ntfy') {
        // JSON na kořen serveru: hlavičky HTTP neunesou češtinu, JSON ano.
        const url = new URL(s.ntfyUrl); const topic = url.pathname.split('/').filter(Boolean).pop();
        url.pathname = url.pathname.replace(/\/[^/]+\/?$/, '/') || '/';
        const token = this.store.secret('ntfyToken');
        const tags = { done: ['clapper'], failed: ['warning'], found: ['mag'], test: ['bell'] }[event];
        response = await this.fetcher(url.href, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ topic, title, message, tags, ...(event === 'failed' ? { priority: 4 } : {}), ...(click ? { click } : {}) }), redirect: 'manual', signal: AbortSignal.timeout(15000) });
      } else {
        const token = this.store.secret('telegramToken');
        response = await this.fetcher(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: s.telegramChat, text: `${title}\n${message}`, disable_web_page_preview: true }), redirect: 'manual', signal: AbortSignal.timeout(15000) });
      }
      await response.body?.cancel();
      if (!response.ok) throw new Error(s.kind === 'ntfy' ? `ntfy odmítl zprávu (HTTP ${response.status}). Ověř adresu a přístupový token.` : `Telegram odmítl zprávu (HTTP ${response.status}). Ověř token bota a chat ID.`);
      this.store.set('notifyStatus', { lastSent: new Date().toISOString(), error: '' });
      return { sent: true };
    } catch (error) {
      const message = error instanceof TypeError || ['AbortError', 'TimeoutError'].includes(error.name) ? 'Služba pro upozornění neodpovídá.' : error.message;
      this.store.set('notifyStatus', { ...this.store.get('notifyStatus', {}), error: message });
      if (event === 'test') throw new Error(message);
      return { sent: false, error: message };
    }
  }
}
