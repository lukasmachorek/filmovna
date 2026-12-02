// Fetch bounded ranges concurrently, but publish only the contiguous, verified prefix.
// Keeping the output ordered preserves existing restart/resume and SHA-256 behavior.
export async function* mediaChunks(url, response, options, fetcher) {
  const {offset, total, headers, signal, onParallel = () => {}, onActivity = () => {}} = options;
  const connections = Math.max(1, Math.min(4, Math.trunc(Number(options.connections)) || 1));
  const partSize = Math.max(1, Math.min(4 * 1024 ** 2, Math.trunc(options.partSize) || 4 * 1024 ** 2));
  const etag = response.headers.get('etag');
  if (connections === 1 || !/^"[^"\r\n]*"$/.test(etag || '') || !Number.isSafeInteger(total) || !Number.isSafeInteger(offset) || offset < 0 || total - offset < partSize * connections) {
    yield* response.body; return;
  }
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort, {once:true});
  if (signal?.aborted) abort();
  const pending = new Map();
  async function load(start) {
    const end = Math.min(total - 1, start + partSize - 1);
    const part = await fetcher(url, {headers:{...headers, Range:`bytes=${start}-${end}`, 'If-Range':etag}, signal:controller.signal});
    const range = part.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (part.status !== 206 || !range || Number(range[1]) !== start || Number(range[2]) !== end || Number(range[3]) !== total || part.headers.get('etag') !== etag || (part.headers.get('content-encoding') && part.headers.get('content-encoding') !== 'identity') || !part.body) {
      await part.body?.cancel();
      throw new Error('Server nepotvrdil správnou část souboru. Stažení lze bezpečně opakovat.');
    }
    const chunks = []; let bytes = 0;
    for await (const chunk of part.body) {
      onActivity();
      bytes += chunk.length;
      if (bytes > end - start + 1) throw new Error('Server poslal příliš velkou část souboru.');
      chunks.push(Buffer.from(chunk));
    }
    if (bytes !== end - start + 1) throw new TypeError('Přenos části souboru se přerušil.');
    return Buffer.concat(chunks, bytes);
  }
  try {
    // Probe before abandoning the original stream. Unsupported servers stay single-stream.
    let first;
    try { first = await load(offset); }
    catch (error) {
      if (signal?.aborted) throw error;
      yield* response.body; return;
    }
    await response.body.cancel();
    onParallel(connections);
    let next = offset + first.length;
    function fill() {
      while (pending.size < connections && next < total) {
        const start = next; next = Math.min(total, next + partSize);
        // Settle immediately so a later range cannot cause an unhandled rejection.
        pending.set(start, load(start).then(value => ({value}), error => ({error})));
      }
    }
    fill(); yield first;
    while (pending.size) {
      const [start, task] = pending.entries().next().value;
      const result = await task; pending.delete(start);
      if (result.error) throw result.error;
      yield result.value; fill();
    }
  } finally {
    controller.abort(); signal?.removeEventListener('abort', abort);
    await Promise.all(pending.values());
  }
}
