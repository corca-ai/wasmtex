/* Read-only SIMD search for the next occupied 4 KiB checkpoint page.
 * The caller bounds each search by the current memory extent. Cache by Memory,
 * not its replaceable ArrayBuffer, so memory.grow cannot leave a stale view.
 * Engines without fixed SIMD support retain the scalar checkpoint scanner.
 * Generated binary: npm run check:checkpoint-scan (or --write to regenerate).
 */
self.wasmtexCheckpointScan = (function() {
  var scanners = new WeakMap();
  return function(memory) {
    if (scanners.has(memory)) return scanners.get(memory);
    var next = null;
    try {
      var binary = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 96, 2, 127, 127, 1, 127, 2, 15, 1, 3, 101, 110, 118, 6, 109, 101, 109, 111, 114, 121, 2, 0, 1, 3, 2, 1, 0, 7, 8, 1, 4, 110, 101, 120, 116, 0, 0, 10, 71, 1, 69, 0, 2, 64, 3, 64, 32, 0, 32, 1, 79, 13, 1, 32, 0, 253, 0, 4, 0, 32, 0, 253, 0, 4, 16, 253, 80, 32, 0, 253, 0, 4, 32, 32, 0, 253, 0, 4, 48, 253, 80, 253, 80, 253, 83, 4, 64, 32, 0, 65, 128, 96, 113, 15, 11, 32, 0, 65, 192, 0, 106, 33, 0, 12, 0, 11, 11, 32, 1, 11]);
      var module = new WebAssembly.Module(binary);
      next = new WebAssembly.Instance(module, { env: { memory: memory } }).exports.next;
    } catch (_) { /* Preserve scalar capture when SIMD is unavailable. */ }
    scanners.set(memory, next);
    return next;
  };
})();
