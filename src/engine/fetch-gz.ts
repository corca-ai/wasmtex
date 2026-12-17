/**
 * Shared gzip-first fetch utility used by both the warmup module and
 * the WasmTex engine for pre-loading TeX Live files.
 */

/** Collect all chunks from a ReadableStream into a single ArrayBuffer. */
export async function readStreamToBuffer(stream: ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
  const reader = stream.getReader()
  const body = new BodyBuffer(0)
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return body.finish().buffer
      body.append(value)
    }
  } finally {
    reader.releaseLock()
  }
}

// Content-Length is an untrusted hint. Delay allocation until data arrives,
// bound the speculative allocation and keep decoded overflow in source order.
class BodyBuffer {
  private direct?: Uint8Array<ArrayBuffer>
  private readonly overflow: Uint8Array[] = []
  private loaded = 0

  constructor(private readonly hint: number) {}

  append(chunk: Uint8Array): void {
    if (!chunk.length) return
    const next = this.loaded + chunk.length
    if (!this.loaded && next <= this.hint && this.hint <= 16 * 1024 * 1024)
      this.direct = new Uint8Array(this.hint)
    if (this.direct && next <= this.direct.length) this.direct.set(chunk, this.loaded)
    else this.overflow.push(chunk)
    this.loaded = next
  }

  finish(): Uint8Array<ArrayBuffer> {
    if (this.direct && this.direct.length === this.loaded) return this.direct
    const result = new Uint8Array(this.loaded)
    let offset = this.loaded
    for (let i = this.overflow.length - 1; i >= 0; i--) {
      const chunk = this.overflow[i]!
      offset -= chunk.length
      result.set(chunk, offset)
    }
    if (this.direct) result.set(this.direct.subarray(0, offset))
    return result
  }
}

function allocationHint(resp: Response, length: number, max: number): number {
  return !resp.headers.has('Content-Encoding') && length <= max ? length : 0
}

/**
 * Read a Response body to bytes, invoking `onProgress` (0→100, clamped) per chunk
 * when a numeric Content-Length is known. Byte progress does not require a
 * Content-Length and remains meaningful for transparently decoded responses.
 * Shared by the pdfTeX and Unicode engines.
 */
export async function readResponseWithProgress(
  resp: Response,
  onProgress?: (pct: number) => void,
  onBytes?: (received: number) => void,
  signal?: AbortSignal,
  maxHint = 16 * 1024 * 1024,
): Promise<Uint8Array<ArrayBuffer>> {
  signal?.throwIfAborted()
  const contentLength = Number.parseInt(resp.headers.get('Content-Length') || '0', 10)
  if (!resp.body) {
    const bytes = new Uint8Array(await resp.arrayBuffer())
    signal?.throwIfAborted()
    if (bytes.length) onBytes?.(bytes.length)
    signal?.throwIfAborted()
    return bytes
  }
  const reader = resp.body.getReader()
  const abort = () => {
    void reader.cancel(signal?.reason).catch(() => undefined)
  }
  signal?.addEventListener('abort', abort, { once: true })
  const body = new BodyBuffer(allocationHint(resp, contentLength, maxHint))
  let loaded = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      signal?.throwIfAborted()
      if (done) break
      if (!value.length) continue
      loaded += value.length
      onBytes?.(loaded)
      signal?.throwIfAborted()
      body.append(value)
      // HTTP-decoded bytes can exceed the compressed Content-Length.
      if (Number.isFinite(contentLength) && contentLength > 0) {
        onProgress?.(Math.min(100, Math.round((loaded / contentLength) * 100)))
      }
    }
  } catch (error) {
    await reader.cancel(error).catch(() => undefined)
    throw error
  } finally {
    signal?.removeEventListener('abort', abort)
    reader.releaseLock()
  }
  return body.finish()
}

/**
 * Fetch a URL, trying `.gz` compressed version first (with DecompressionStream),
 * falling back to the raw URL. Returns null if both fail.
 */
export async function fetchGzWithFallback(
  url: string,
  opts?: RequestInit,
): Promise<ArrayBuffer | null> {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const resp = await fetch(`${url}.gz`, opts)
      if (resp.ok) {
        const ds = new DecompressionStream('gzip')
        return await readStreamToBuffer(resp.body!.pipeThrough(ds))
      }
    } catch {
      // .gz fetch or decompress failed — try raw
    }
  }

  try {
    const resp = await fetch(url, opts)
    if (!resp.ok) return null
    return await resp.arrayBuffer()
  } catch {
    return null
  }
}
