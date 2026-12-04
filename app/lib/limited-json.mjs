// Bound decoded bytes even when the upstream omits or misreports Content-Length.
export async function limitedJson(response, limit = 5_000_000) {
  if (Number(response.headers.get('content-length') || 0) > limit) {
    await response.body?.cancel();
    throw new Error('Response is too large.');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty response.');
  const decoder = new TextDecoder();
  let size = 0, raw = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('Response is too large.');
      }
      raw += decoder.decode(value, {stream: true});
    }
    return JSON.parse(raw + decoder.decode());
  } finally { reader.releaseLock(); }
}
