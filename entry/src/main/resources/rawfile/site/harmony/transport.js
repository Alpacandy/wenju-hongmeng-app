/* The caller still receives a Fetch Response, including a cancellable SSE body. */
class WenjuTransport {
  constructor(send) {
    this.send = send;
    this.next = 0;
    this.active = new Map();
  }

  fetch(endpoint, options) {
    const id = 'net-' + (++this.next);
    const signal = options.signal;
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(new DOMException('请求已取消', 'AbortError')); return; }
      const abort = () => this.abort(id,signal?.reason);
      this.active.set(id, {resolve, reject, signal, abort, parts: [], stream: null});
      if (signal) signal.addEventListener('abort', abort, {once:true});
      try {
        const credential = new Headers(options.headers).get('Authorization') || '';
        this.send({kind:'net', id, endpoint, body: options.body, credential:credential.replace(/^Bearer\s+/i,'')});
      } catch (error) {
        this.finish(id);
        reject(error);
      }
    });
  }

  finish(id) {
    const entry = this.active.get(id);
    if (entry && entry.signal) entry.signal.removeEventListener('abort',entry.abort);
    this.active.delete(id);
  }

  abort(id,reason) {
    if (!this.active.has(id)) return;
    this.send({kind:'cancel',id});
    this.handle({kind:'netError',id,data:'请求已取消'}, reason || new DOMException('请求已取消','AbortError'));
  }

  handle(event, failure) {
    const e = this.active.get(event.id);
    if (!e) return;
    if (event.kind === 'sse' && !e.stream) {
      const stream = new ReadableStream({
        start(controller) { e.stream = controller; },
        cancel: () => { this.send({kind:'cancel',id:event.id}); this.finish(event.id); }
      });
      e.resolve(new Response(stream, {headers:{'Content-Type':'text/event-stream'}}));
      for (const part of e.parts) e.stream.enqueue(new TextEncoder().encode(part));
      e.parts.length = 0;
    }
    if (event.kind === 'chunk' || event.kind === 'sse') {
      if (e.stream) e.stream.enqueue(new TextEncoder().encode(event.data));
      else e.parts.push(event.data);
      return;
    }
    this.finish(event.id);
    if (event.kind === 'netError' || (e.stream && !(event.status >= 200 && event.status < 300))) {
      const error = failure || new Error(event.data || ('HTTP ' + event.status));
      if (e.stream) e.stream.error(error); else e.reject(error);
    } else if (e.stream) {
      e.stream.close();
    } else {
      e.resolve(new Response(event.status === 204 ? null : e.parts.join(''), {status:event.status}));
    }
  }
}
if (typeof module !== 'undefined') module.exports = WenjuTransport;
