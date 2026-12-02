/* Exact zero-suffix capture for auxiliary engines. The imported memory is
 * read-only to this module; each 64-byte suffix block must be all zero before
 * it can be omitted. restoreHeapMemory writes the prefix and clears the rest.
 * See heap-prefix.wat and verification/checkpoints/HeapPrefix.lean.
 * Generated binary: npm run check:heap-prefix (or --write to regenerate).
 */
self.wasmtexHeapPrefix = function(memory) {
  var bytes = new Uint8Array(memory.buffer);
  // The scanner uses positive i32 extents and whole 64-byte blocks. Preserve
  // full-copy behavior for other extents or engines without fixed SIMD support.
  if (bytes.length > 0x7fffffff || bytes.length % 64) return bytes.slice();
  var end;
  try {
    var binary = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 6, 1, 96, 1, 127, 1, 127, 2, 15, 1, 3, 101, 110, 118, 6, 109, 101, 109, 111, 114, 121, 2, 0, 1, 3, 2, 1, 0, 7, 10, 1, 6, 115, 117, 102, 102, 105, 120, 0, 0, 10, 74, 1, 72, 0, 2, 64, 3, 64, 32, 0, 69, 13, 1, 32, 0, 65, 16, 107, 253, 0, 4, 0, 32, 0, 65, 32, 107, 253, 0, 4, 0, 253, 80, 32, 0, 65, 48, 107, 253, 0, 4, 0, 32, 0, 65, 192, 0, 107, 253, 0, 4, 0, 253, 80, 253, 80, 253, 83, 13, 1, 32, 0, 65, 192, 0, 107, 33, 0, 12, 0, 11, 11, 32, 0, 11]);
    var module = new WebAssembly.Module(binary);
    var instance = new WebAssembly.Instance(module, { env: { memory: memory } });
    end = instance.exports.suffix(bytes.length);
  } catch (_) {
    return bytes.slice();
  }
  return bytes.slice(0, end);
};
