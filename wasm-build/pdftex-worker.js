// =============================================================================
// pdftex-worker.js — authored Web Worker controller for pdfTeX WASM with SyncTeX
// =============================================================================
//
// This authored worker controller loads the generated Emscripten module at the
// bottom of the file. Keeping the two files separate makes the protocol and
// cache policy reviewable without editing generated code.
//
// The protocol uses postMessage with a {cmd, ...} object. Supported commands:
//   compilelatex   — compile the current .tex file, return PDF + SyncTeX
//   compileformat  — compile a format file (.fmt)
//   writefile      — write a file to the virtual filesystem
//   readfile       — read a file from the virtual filesystem
//   mkdir          — create a directory in the virtual filesystem
//   setmainfile    — set the main .tex entry point
//   settexliveurl  — set the TexLive package server endpoint
//   preloadtexlive — pre-load a texlive file into MEMFS cache
//   flushcache     — clear the working directory
//   grace          — gracefully shut down the worker
//
// After compilation, this worker reads the .synctex file from the WASM
//   virtual filesystem and includes it in the compile response message.
//   The engine is invoked with -synctex=1 to enable SyncTeX output.
//
// =============================================================================

// The build bundles shared-file, resolver evidence and kpse name helpers before this controller.

// --- Constants ---------------------------------------------------------------

var TEXCACHEROOT = "/tex";  // Cache for downloaded TexLive packages
var WORKROOT = "/work";     // Working directory for compilation

// Semantic trace hooks: written to __strace.tex file, then \input'd right after
// \begin{document} in the source. Runs after all \AtBeginDocument hooks, capturing
// the FINAL definitions of \label/\ref/etc (post-hyperref and other packages).
// Uses \makeatletter for @ in names; avoids _ (catcode 8 in standard LaTeX).
var SEMANTIC_TRACE_TEX = [
    "\\makeatletter",
    "\\newwrite\\st@trace",
    "\\immediate\\openout\\st@trace=\\jobname.trace\\relax",
    "\\let\\st@orig@label\\label",
    "\\renewcommand{\\label}[1]{\\immediate\\write\\st@trace{L:#1}\\st@orig@label{#1}}%",
    "\\let\\st@orig@ref\\ref",
    "\\renewcommand{\\ref}[1]{\\immediate\\write\\st@trace{R:#1}\\st@orig@ref{#1}}%",
    "\\let\\st@orig@pageref\\pageref",
    "\\renewcommand{\\pageref}[1]{\\immediate\\write\\st@trace{R:#1}\\st@orig@pageref{#1}}%",
    "\\@ifundefined{eqref}{}{%",
    "  \\let\\st@orig@eqref\\eqref",
    "  \\renewcommand{\\eqref}[1]{\\immediate\\write\\st@trace{R:#1}\\st@orig@eqref{#1}}%",
    "}%",
    "\\makeatother",
    ""
].join("\n");

// --- Worker state ------------------------------------------------------------

self.memlog = "";                // Captured stdout/stderr from pdfTeX
self.initmem = undefined;        // Snapshot of WASM heap after initialization
self._extraMemory = 0;           // Grow to the original allowance only after main-memory exhaustion.
self.mainfile = "main.tex";      // Main .tex file to compile
self.texlive_endpoint = "";      // TexLive package server URL (set by host)

// --- Emscripten Module configuration -----------------------------------------
//
// This object is picked up by the Emscripten-generated code that follows
// this file (appended by emcc). It configures the WASM runtime before it
// starts loading.

var Module = self.Module = {};
if (self.__wasmtexWasmBinary) Module["wasmBinary"] = self.__wasmtexWasmBinary;

// Capture pdfTeX's stdout/stderr into self.memlog so we can return the
// compilation log to the host.
Module["print"] = function(a) {
    self.memlog += a + "\n";
};

Module["printErr"] = function(a) {
    self.memlog += a + "\n";
};

// Create the virtual filesystem directories before the WASM module starts.
Module["preRun"] = function() {
    FS.mkdir(TEXCACHEROOT);
    FS.mkdir(WORKROOT);
};

// After WASM initialization completes, snapshot the heap memory and notify
// the host that the engine is ready.
Module["postRun"] = function() {
    var heap = hcSupported(), preview = typeof _setPreviewPageLimit === "function";
    if (heap) hcEnsureDataBuffer();
    self.postMessage({ result: "ok", transportPrefetch: true, heapCheckpoints: heap,
        lineCheckpoints: heap, fileCheckpoints: heap, sharedCheckpoints: heap,
        pagePreview: preview, pagePreviewFallback: heap, resumeRecorder: heap,
        pagePreviewFork: heap && preview, previewChannel: typeof MessagePort === "function" });
    self.initmem = dumpHeapMemory();
};

// If the WASM engine crashes (abort), report failure to the host.
Module["onAbort"] = function() {
    self.memlog += "Engine crashed";
    self.postMessage({
        "result": "failed",
        "status": -254,
        "log": self.memlog,
        "cmd": "compile"
    });
    return;
};

// --- Heap memory management --------------------------------------------------
//
// pdfTeX modifies global state during compilation. To allow multiple
// compilations in the same worker, we snapshot the WASM heap after
// initialization and restore it before each compilation. This is much
// faster than re-initializing the entire WASM module.

function dumpHeapMemory() {
    var started = performance.now();
    var src = wasmMemory.buffer;
    // Retain only the prefix through the last nonzero 8-byte block. The omitted suffix
    // is restored as zeros, avoiding a second copy of unused initial capacity.
    // Object.is distinguishes -0 (nonzero sign bit) from all-zero bytes. Reading
    // doubles halves the scan iterations; NaNs and other bit patterns are retained.
    var words = new Float64Array(src);
    // Nothing above the allocator's break has been written.
    var idle = hcIdleRanges();
    var end = Math.min(words.length, idle.length ? idle[idle.length - 1][0] / 8 : words.length);
    while (end > 0 && Object.is(words[end - 1], 0)) end--;
    var dst = new Uint8Array(src, 0, end * 8).slice();
    self._heapSnapshotMs = performance.now() - started;
    return dst;
}

function restoreHeapMemory() {
    var started = performance.now();
    if (self.initmem === undefined) {
        console.error("Cannot restore heap: no snapshot taken");
        return 0;
    }
    var dst = new Uint8Array(wasmMemory.buffer);
    var next = hcMemoryScanner(hcIdleRanges());
    dst.set(self.initmem);
    // Zero out the omitted initial suffix and any grown memory.
    // memory.grow() during compilation expands the heap but restoreHeapMemory
    // only copies back the initial region — the grown pages retain stale data
    // from the previous compilation (TeX hash entries, macro definitions, input
    // stack frames). This causes "Command already defined" / "Can be used only
    // in preamble" / "text input levels exceeded" on subsequent compiles.
    if (dst.length > self.initmem.length) {
        hcClearMemory(dst, self.initmem.length, dst.length, next);
    }
    return performance.now() - started;
}

// --- Virtual filesystem helpers ----------------------------------------------

// Close any open file streams in Emscripten's FS. This prevents "too many
// open files" errors across multiple compilations.
function closeFSStreams() {
    // Start at fd 3 — skip stdin (0), stdout (1), stderr (2).
    // Closing stdout/stderr breaks all pdfTeX output: C-side FILE structs
    // (restored by restoreHeapMemory) expect these fds to be open, but
    // JS-side FS.streams would be null → fd_write fails silently → exit(1).
    for (var i = 3; i < FS.streams.length; i++) {
        var stream = FS.streams[i];
        if (!stream) continue;
        try {
            FS.close(stream);
        } catch(e) {
            // Ignore errors closing already-closed streams
        }
    }
}

// Recursively remove all files and subdirectories under a directory.
// Used by flushcache to reset the working directory between compilations.
function cleanDir(dir) {
    var l = FS.readdir(dir);
    for (var i in l) {
        var item = l[i];
        if (item === "." || item === "..") continue;
        item = dir + "/" + item;

        var fsStat = undefined;
        try {
            fsStat = FS.stat(item);
        } catch(err) {
            console.error("Not able to fsstat " + item);
            continue;
        }

        if (FS.isDir(fsStat.mode)) {
            cleanDir(item);
        } else {
            try {
                FS.unlink(item);
            } catch(err) {
                console.error("Not able to unlink " + item);
            }
        }
    }

    // Remove the directory itself (unless it's a root dir)
    if (dir !== WORKROOT && dir !== TEXCACHEROOT) {
        try {
            FS.rmdir(dir);
        } catch(err) {
            console.error("Not able to rmdir " + dir);
        }
    }
}

// Preserve files outside the WASM heap while INITEX uses the working directory.
function snapshotDirectory(dir, entries) {
    entries = entries || [];
    FS.readdir(dir).forEach(function(name) {
        if (name === "." || name === "..") return;
        var path = dir + "/" + name;
        if (FS.isDir(FS.stat(path).mode)) {
            entries.push({ path: path, data: null });
            snapshotDirectory(path, entries);
        } else {
            entries.push({ path: path, data: FS.readFile(path, { encoding: "binary" }) });
        }
    });
    return entries;
}

function restoreDirectory(entries) {
    entries.forEach(function(entry) {
        if (entry.data === null) FS.mkdirTree(entry.path);
        else FS.writeFile(entry.path, entry.data);
    });
}

// --- Execution context -------------------------------------------------------

// Prepare for a compilation by resetting the log, restoring the heap to its
// initial state, closing stale file streams, and changing to the working dir.
function prepareExecutionContext() {
    self.memlog = "";
    var restoreMs = restoreHeapMemory();
    if (self._activePhaseTimings) self._activePhaseTimings.heapRestoreMs += restoreMs;
    closeFSStreams();
    FS.chdir(WORKROOT);
}

// --- DRY helpers -------------------------------------------------------------

// Write texmf.cnf so kpathsea can find fonts/styles and has enough memory.
function writeTexmfCnf(buildingFormat) {
    var extra = buildingFormat ? 10000000 : self._extraMemory;
    var texmfCnf = [
        "% texmf.cnf for WASM pdfTeX — matches TeX Live 2025 defaults",
        "% Path configuration — kpathsea needs these to find files in CWD",
        "TEXINPUTS = .;" + TEXCACHEROOT + "//",
        "TFMFONTS = .;" + TEXCACHEROOT + "//",
        "T1FONTS = .;" + TEXCACHEROOT + "//",
        "AFMFONTS = .;" + TEXCACHEROOT + "//",
        "TEXFONTMAPS = .;" + TEXCACHEROOT + "//",
        "ENCFONTS = .;" + TEXCACHEROOT + "//",
        "VFFONTS = .;" + TEXCACHEROOT + "//",
        "TEXFORMATS = .;" + TEXCACHEROOT + "//",
        "TEXPOOL = .;" + TEXCACHEROOT + "//",
        "% Memory parameters (Maximized for TeX Live 2025 Format Building)",
        "main_memory = 12000000",
        "extra_mem_top = " + extra,
        "extra_mem_bot = " + extra,
        "font_mem_size = 8000000",
        "font_max = 9000",
        "pool_size = 10000000",
        "buf_size = 5000000",
        "hash_extra = 2000000",
        "save_size = 200000",
        "stack_size = 50000",
        "trie_size = 1500000",
        "hyph_size = 32767",
        "max_strings = 1000000",
        "string_vacancies = 200000",
        "nest_size = 2000",
        "param_size = 20000",
        ""
    ].join("\n");
    FS.writeFile(WORKROOT + "/texmf.cnf", texmfCnf);
}

// Run _main() directly, bypassing Emscripten's callMain().
// CRITICAL: We must NOT use Emscripten's callMain because it calls exitJS()
// which invokes exitRuntime(), setting runtimeExited=true. This flag is
// JavaScript-side state that prepareExecutionContext() does NOT restore
// (it only restores WASM heap memory). Subsequent calls then fail because
// the Emscripten runtime thinks it's already shut down.
//
// Instead, we call _main() directly and catch ExitStatus ourselves — exactly
// like the original base format build code on the main branch.
//
// args should NOT include the program name — it's prepended automatically.
// IMPORTANT: Do NOT name this function "callMain" — that would shadow
// Emscripten's version and break its internal uses.
function runMain(programName, args) {
    var savedProgram = thisProgram;
    thisProgram = "./" + programName;

    // Build argv: [programName, ...args, NULL]
    var fullArgs = [programName].concat(args);
    var argPtrs = fullArgs.map(allocateString);
    argPtrs.push(0); // NULL terminator
    var argv = _malloc(argPtrs.length * 4);
    var dv = new DataView(wasmMemory.buffer);
    for (var i = 0; i < argPtrs.length; i++) {
        dv.setUint32(argv + i * 4, argPtrs[i], true);
    }

    var status;
    try {
        status = _main(fullArgs.length, argv);
    } catch(e) {
        if (e instanceof ExitStatus) {
            status = e.status;
        } else {
            _free(argv);
            thisProgram = savedProgram;
            throw e;
        }
    }
    _free(argv);
    thisProgram = savedProgram;
    return status;
}

// Read every INPUT entry from a recorder file. Keep the raw path so the host can
// distinguish /work project files from /tex/system files and normalize against
// its authoritative project VFS. Filtering by extension here would silently lose
// \includegraphics, \input-ed data, and project-local fonts.
// TeX names its outputs after the job, not after the path it was given. A run
// over `paper/main.tex` writes `main.pdf`, `main.log` and `main.synctex.gz`
// into the working directory, so an output path built from the full input path
// names a file that was never written: the compile succeeds, and the caller is
// handed no PDF. The job name is the input's base name without its extension.
function jobNameForMain(mainFile) {
  var name = mainFile.slice(mainFile.lastIndexOf('/') + 1)
  return name.replace(/\.[^.]+$/, '')
}

function readRecorderInputs(jobName, keepFile) {
    var flsPath = WORKROOT + "/" + jobName + ".fls";
    var inputs = null;
    try {
        var flsData = FS.readFile(flsPath, { encoding: "utf8" });
        if (flsData) {
            inputs = flsData.trimEnd().split("\n")
                .filter(function(line) { return line.startsWith("INPUT "); })
                .map(function(line) { return line.slice(6); });
            inputs = Array.from(new Set(inputs));
        }
    } catch(e) {}
    if (!keepFile) { try { FS.unlink(flsPath); } catch(e) {} }
    return inputs;
}

function mergeRecorderInputs(first, second) {
    if (first === null || second === null) return null;
    return Array.from(new Set(first.concat(second)));
}

function recorderProjectPath(raw) {
    var path = raw;
    if (path.startsWith(WORKROOT + "/")) path = path.slice(WORKROOT.length + 1);
    else if (path.startsWith("/")) return null;
    var parts = [];
    path.split("/").forEach(function(part) {
        if (!part || part === ".") return;
        if (part === "..") parts.pop();
        else parts.push(part);
    });
    return parts.join("/");
}

function invalidatePreambleForWrite(filename) {
    if (!self._preambleInputFiles) return;
    var projectPath = recorderProjectPath(filename);
    var dependedOn = self._preambleInputFiles.some(function(raw) {
        return recorderProjectPath(raw) === projectPath;
    });
    if (!dependedOn) return;
    self._preambleFmtData = null;
    self._preambleInputFiles = null;
    self._preambleHash = "";
    self._preambleSource = null;
}

// --- Preamble snapshot -------------------------------------------------------

self._preambleHash = "";
self._preambleSource = null;
self._preambleFmtData = null;
self._preambleInputFiles = null;
self._fmtIsNative = false;    // true only when base format was built by our WASM binary
self._preambleSnapshotEnabled = true;  // host opt-out: false forces full compiles

// Split TeX source into preamble (before \begin{document}) and body (including it).
function extractPreamble(texSource) {
    var marker = "\\begin{document}";
    var searchFrom = 0;
    while (true) {
        var idx = texSource.indexOf(marker, searchFrom);
        if (idx === -1) return null;
        // Skip if \begin{document} is inside a comment
        var lineStart = texSource.lastIndexOf("\n", idx - 1) + 1;
        if (texSource.substring(lineStart, idx).indexOf("%") >= 0) {
            searchFrom = idx + marker.length;
            continue;
        }
        return {
            preamble: texSource.substring(0, idx),
            body: texSource.substring(idx),
            preambleLineCount: texSource.substring(0, idx).split("\n").length
        };
    }
}

// Legacy wire/cache metadata only. Exact preamble text owns cache admission.
function simpleHash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) {
        h = ((h << 5) - h) + str.charCodeAt(i);
        h = h | 0;
    }
    return h.toString(36);
}

// Build a format file from the preamble text (everything before \begin{document}).
// Returns the format binary (Uint8Array) on success, null on failure.
function buildPreambleFormat(preambleText) {
    prepareExecutionContext();
    writeTexmfCnf(true);
    try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}
    self._preambleInputFiles = null;

    // Base format must be available for -ini "&pdflatex"
    if (self._fmtData) {
        self.wasmtexSharedFiles.write(TEXCACHEROOT + "/pdflatex.fmt", self._fmtData);
        texlive200_cache["10/pdflatex.fmt"] = TEXCACHEROOT + "/pdflatex.fmt";
        self.wasmtexSharedFiles.write(WORKROOT + "/pdflatex.fmt", self._fmtData);
    }

    // preamble + \dump (no \begin{document})
    FS.writeFile(WORKROOT + "/_preamble.tex", preambleText + "\\dump\n");

    var status = runMain("pdflatex", ["-ini", "-interaction=nonstopmode",
                                       "-recorder", "&pdflatex", "_preamble.tex"]);
    self._preambleInputFiles = readRecorderInputs("_preamble");

    if (status === 0) {
        // Check build log for errors that indicate a broken format
        if (self.memlog.includes("Fatal format file error") ||
            self.memlog.includes("I can\\'t go on")) {
            return null;
        }
        try {
            var fmt = FS.readFile(WORKROOT + "/_preamble.fmt", { encoding: "binary" });
            if (self._fmtData && fmt.length < self._fmtData.length * 0.5) {
                return null;
            }
            return fmt;
        } catch(e) { return null; }
    }
    return null;
}

// --- TexLive package fetching ------------------------------------------------
//
// When pdfTeX needs a file (font, style, etc.) that isn't in the virtual
// filesystem, kpathsea calls kpse_find_file_impl. This function fetches
// the file from the TexLive server via synchronous XHR and caches it.
//
// The caching uses two maps:
//   texlive200_cache: maps format/filename to the saved path (for hits)
//   texlive404_cache: maps format/filename to 1 (for misses)
//
// Cache entries persist across compilations. The 404 cache prevents
// repeated requests for files that don't exist on the server.

// Allocate a C-style null-terminated string on the WASM heap.
// Replaces deprecated allocate(intArrayFromString(...), "i8", ALLOC_NORMAL).
function allocateString(str) {
    var len = lengthBytesUTF8(str) + 1;
    var ptr = _malloc(len);
    stringToUTF8(str, ptr, len);
    return ptr;
}

// Speculation stores HTTP responses only. No MEMFS path or kpse cache entry exists
// until the ordinary resolver chooses this exact candidate, preserving IfFileExists.
var texliveTransport = Object.create(null);
var texlive404_cache = {};
var texlive200_cache = {};
var texlive404_source = {};
var texlive200_source = {};

// --- Bloom filter for CDN existence checks -----------------------------------
//
// When loaded, the bloom filter lets us skip sync XHR for files that definitely
// don't exist on the CDN. This eliminates 403 errors in the browser console
// (which JS cannot suppress). False positives (bloom says YES but file missing)
// are harmless — the XHR will fail and the 404 cache catches it as before.
//
// Binary format: [4B magic "BF01"] [1B k] [4B m big-endian] [ceil(m/8)B bits]
// Hash: FNV-1a based double hashing: h_i = (h1 + i * h2) mod m

var bloom_bits = null;  // Uint8Array of the bit array
var bloom_k = 0;        // number of hash functions
var bloom_m = 0;        // number of bits

function fnv1a(str) {
    // Returns two 32-bit hashes as [h1, h2] for double hashing.
    // h1 = FNV-1a with standard offset basis
    // h2 = FNV-1a with different offset basis
    var h1 = 0x811c9dc5 | 0;
    var h2 = 0x01000193 | 0;  // different seed for second hash
    for (var i = 0; i < str.length; i++) {
        var c = str.charCodeAt(i);
        h1 = h1 ^ c;
        h1 = Math.imul(h1, 0x01000193);
        h2 = h2 ^ c;
        h2 = Math.imul(h2, 0x01000193);
    }
    return [h1 >>> 0, h2 >>> 0];
}

function bloomCheck(key) {
    // Returns true if the key MIGHT exist, false if it DEFINITELY does not.
    if (!bloom_bits) return true;  // no bloom filter loaded → allow XHR
    var hashes = fnv1a(key);
    var h1 = hashes[0];
    var h2 = hashes[1];
    for (var i = 0; i < bloom_k; i++) {
        var bit = (h1 + Math.imul(i, h2)) >>> 0;
        bit = bit % bloom_m;
        var byteIdx = bit >>> 3;
        var bitIdx = bit & 7;
        if ((bloom_bits[byteIdx] & (1 << bitIdx)) === 0) {
            return false;
        }
    }
    return true;
}

// retryExtensions and bloomCandidates are defined in kpse-resolve.js, prepended
// before the generated module loads. bloomMaybe skips the XHR only when none of the bucket keys the
// fallback could fetch is in the bloom — see kpse-resolve.js for why request
// and stored names differ by extension.
function bloomMaybe(format, reqname) {
    var keys = bloomCandidates(format, reqname);
    for (var i = 0; i < keys.length; i++) {
        if (bloomCheck(keys[i])) return true;
    }
    return false;
}

// On-disk name inside the flat TEXCACHEROOT for a fetched or preloaded file.
// Ensures standard extensions for known formats so same-named files of
// different formats (TFM vs VF, BibTeX .bib vs .bst) never share a path.
function cacheFileName(format, name) {
    if (format === 3 && !name.endsWith(".tfm")) return name + ".tfm";
    if (format === 6 && !name.endsWith(".bib")) return name + ".bib";
    if (format === 7 && !name.endsWith(".bst")) return name + ".bst";
    if (format === 10 && !name.endsWith(".fmt")) return name + ".fmt";
    return name;
}

function kpse_find_file_impl(nameptr, format, mustexist) {
    var found = findTexliveFile(nameptr, format, mustexist);
    if (found || format !== 3 || !mustexist) return found;
    var path = generatedFont("tfm", UTF8ToString(nameptr));
    return path ? allocateString(path) : 0;
}

function findTexliveFile(nameptr, format, _mustexist) {
    var reqname = UTF8ToString(nameptr);

    // Strip leading '*' or '&' — INITEX/fmt loader prefixes.
    if (reqname.startsWith("*") || reqname.startsWith("&")) {
        reqname = reqname.substring(1);
    }

    // Only fetch bare filenames, not paths
    if (reqname.includes("/")) {
        return 0;
    }

    var cacheKey = format + "/" + reqname;

    // Check caches first
    if (cacheKey in texlive404_cache) {
        self.wasmtexResolverEvidence(reqname, format, "mirror-absent", [{
            "source": texlive404_source[cacheKey] || "durable-negative",
            "outcome": "not-found"
        }]);
        return 0;
    }
    if (cacheKey in texlive200_cache) {
        var savepath = texlive200_cache[cacheKey];
        self.wasmtexResolverEvidence(reqname, format, "resolved", [{
            "source": texlive200_source[cacheKey] || "session-cache",
            "outcome": "hit"
        }]);
        return allocateString(savepath);
    }

    // Bloom filter check: if no name the fallback could resolve is on the CDN,
    // skip the XHR entirely. This prevents 403 errors in the browser console
    // that JS cannot suppress, without blocking files the bucket stores under a
    // different extension than kpathsea requested (see bloomMaybe).
    if (!bloomMaybe(format, reqname)) {
        texlive404_cache[cacheKey] = 1;
        texlive404_source[cacheKey] = "bloom-filter";
        self.wasmtexResolverEvidence(reqname, format, "mirror-absent", [{
            "source": "bloom-filter", "outcome": "not-found"
        }]);
        return 0;
    }

    var resolverAttempts = [];
    // Helper for actual fetch
    function tryFetch(name) {
        // Notify host about the download
        self.postMessage({ "cmd": "downloading", "file": name });

        var transportKey = format + "/" + name;
        var prefetched = texliveTransport[transportKey];
        if (prefetched) {
            delete texliveTransport[transportKey];
            resolverAttempts.push({ "source": "warmup-cache", "outcome": "hit", "candidate": name, "status": 200 });
            return {
                status: 200,
                response: prefetched.data,
                getResponseHeader: function() { return prefetched.fileId; }
            };
        }
        var url = self.texlive_endpoint + "pdftex/" + format + "/" + name;
        try {
            var xhr = self.wasmtexDownloadAsset(url, format);
            resolverAttempts.push({
                "source": "network",
                "outcome": xhr.status === 200 ? "hit" : "not-found",
                "candidate": name,
                "status": xhr.status
            });
            return xhr;
        } catch(err) {
            resolverAttempts.push({
                "source": "network", "outcome": "transport-error", "candidate": name
            });
            self.wasmtexResolverEvidence(reqname, format, "transport-error", resolverAttempts);
            throw err;
        }
    }

    // Fetch only the names the bloom filter cannot rule out, in kpathsea's
    // preference order (exact, stripped, appended extensions); stop at the
    // first hit. bloomMaybe above already guaranteed at least one candidate.
    var candidates = fetchCandidates(format, reqname, bloom_bits ? bloomCheck : null);
    var xhr = null;
    for (var ci = 0; ci < candidates.length; ci++) {
        var candidateXhr = tryFetch(candidates[ci]);
        if (candidateXhr && candidateXhr.status === 200) {
            xhr = candidateXhr;
            reqname = candidates[ci];
            break;
        }
        if (candidateXhr) xhr = candidateXhr;
    }

    if (xhr && xhr.status === 200) {
        var arraybuffer = xhr.response;
        // fileid header comes from texlive server; static hosting won't have it
        var fileid = xhr.getResponseHeader("fileid") || reqname;
        savepath = TEXCACHEROOT + "/" + cacheFileName(format, fileid);
        var data = new Uint8Array(arraybuffer);
        FS.writeFile(savepath, data);

        // For format files (type 10), also write to working directory.
        // pdfTeX's open_fmt_file uses fopen() directly on the name from
        // pack_buffered_name — it does NOT use kpse_find_file's return path.
        // So the file must exist where fopen() looks: the working directory.
        if (format === 10) {
            var wdpath = WORKROOT + "/" + reqname;
            FS.writeFile(wdpath, data);
            // console.log("[kpse] Format file also written to " + wdpath);
        }

        texlive200_cache[cacheKey] = savepath;
        texlive200_source[cacheKey] = "session-cache";
        delete texlive404_source[cacheKey];
        self.wasmtexResolverEvidence(
            UTF8ToString(nameptr).replace(/^[*&]/, ""), format, "resolved", resolverAttempts
        );
        var ptr = allocateString(savepath);
        return ptr;
    } else {
        var sawMirrorResponse = resolverAttempts.length > 0 && resolverAttempts.every(function(attempt) {
            return attempt.outcome === "not-found";
        });
        if (sawMirrorResponse) {
            texlive404_cache[cacheKey] = 1;
            texlive404_source[cacheKey] = "network";
        }
        self.wasmtexResolverEvidence(
            UTF8ToString(nameptr).replace(/^[*&]/, ""),
            format,
            sawMirrorResponse ? "mirror-absent" : "transport-error",
            resolverAttempts
        );
        return 0;
    }
}

// --- Fonts made from Metafont source ----------------------------------------
//
// A font without an outline exists only as Metafont source; see metafont-bridge.js.

function generatedFont(kind, name, dpi) {
    // An engine directory from before Metafont has no bridge; the font then stays missing.
    try {
        if (!self.wasmtexMetafont) importScripts("wasmtex-metafont.js");
    } catch (err) {
        return null;
    }
    if (!self.wasmtexMetafont) return null;
    var host = { "fs": FS, "cacheRoot": TEXCACHEROOT, "workRoot": WORKROOT };
    return kind === "pk"
        ? self.wasmtexMetafont.makePk(name, dpi, host)
        : self.wasmtexMetafont.makeTfm(name, host);
}

function kpse_find_pk_impl(nameptr, dpi) {
    var path = generatedFont("pk", UTF8ToString(nameptr), dpi);
    return path ? allocateString(path) : 0;
}

// --- Compilation routines ----------------------------------------------------

// compileLaTeXRoutine — Main compilation entry point
//
// This is where SyncTeX integration happens. After pdfTeX compiles the
// document (with -synctex=1 implicitly enabled), we:
//   1. Read the generated PDF from the virtual filesystem
//   2. Read the generated .synctex file (if it exists)
//   3. Send both back to the host in the compile response
//
// The .synctex file contains source-to-PDF position mappings that enable
// click-to-jump between the editor and PDF viewer.
async function compileLaTeXRoutine(data, started, timings) {
    var routineStart = started === undefined ? performance.now() : started;
    var phaseTimings = self._activePhaseTimings = timings || {
        formatInstallMs: 0,
        heapSizeBytes: wasmMemory.buffer.byteLength,
        heapRestoreMs: 0,
        heapSnapshotBytes: self.initmem ? self.initmem.byteLength : 0,
        heapSnapshotMs: self._heapSnapshotMs || 0,
        preambleBuildMs: 0,
        preambleExportMs: 0,
        postProcessMs: 0,
        texRunMs: 0,
        workerTotalMs: 0
    };
    if (hcSupported()) self._extraMemory = 10000000;
    var compactFiles = self._extraMemory === 0 ? snapshotDirectory(WORKROOT) : null;
    prepareExecutionContext();

    // kpathsea does lstat(argv[0]) to find the program directory.
    try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}

    // Build format file on first compilation.
    if (!self._fmtData) {
        // INITEX needs a clean directory, but the caller's project must survive
        // both success and failure. Keep /tex and its resolver maps consistent.
        var savedFiles = snapshotDirectory(WORKROOT);
        try {
            cleanDir(WORKROOT);
            prepareExecutionContext();

            try { FS.writeFile(WORKROOT + "/pdfetex", ""); } catch(e) {}

            // Dummy 'nul:' device for TeX
            try { FS.writeFile(WORKROOT + "/nul:", ""); } catch(e) {}

            // Inject minimal language.dat to speed up format building (avoids 100+ XHRs)
            var minLangDat = [
                "usenglish hyphen.tex",
                "=usenglishmax",
                "ukenglish  loadhyph-en-gb.tex",
                ""
            ].join("\n");
            try { FS.writeFile(WORKROOT + "/language.dat", minLangDat); } catch(e) {}

            writeTexmfCnf(true);

            // Ensure no stale format file exists in WORKROOT before -ini run.
            // An incompatible stale format would leave 2025 INITEX "stymied".
            try { FS.unlink(WORKROOT + "/pdflatex.fmt"); } catch(e) {}

            // Re-add * prefix to enable e-TeX extensions (required by modern LaTeX)
            // The mirror resolver strips this '*' before requesting the format.
            var fmtStatus = runMain("pdfetex", ["-ini", "-interaction=nonstopmode", "*pdflatex.ini"]);

            if (fmtStatus === 0) {
                try {
                    self._fmtData = FS.readFile(WORKROOT + "/pdflatex.fmt", { encoding: "binary" });
                    self._fmtBuiltThisSession = true;
                    self._fmtIsNative = true;
                } catch(e) {
                    self.memlog += "\nFormat build succeeded but cannot read output: " + e;
                    fmtStatus = -253;
                }
            }
            if (fmtStatus !== 0) {
                self.postMessage({
                    "result": "failed",
                    "status": fmtStatus,
                    "log": self.memlog,
                    "cmd": "compile"
                });
                return; // STOP HERE
            }
        } finally {
            cleanDir(WORKROOT);
            restoreDirectory(savedFiles);
        }
        prepareExecutionContext();
        try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}
    }

    // --- Preamble snapshot ---------------------------------------------------
    // Detect preamble changes and build a cached format to speed up body edits.
    // We swap which format file gets loaded via the kpse cache.
    var usedPreamble = false;
    var preambleRebuilt = false;
    var texSource = null;
    try { texSource = FS.readFile(WORKROOT + "/" + self.mainfile, { encoding: "utf8" }); }
    catch(e) {}

    var split = texSource ? extractPreamble(texSource) : null;

    if (split && self._fmtIsNative && self._preambleSnapshotEnabled) {
        if (split.preamble === self._preambleSource && self._preambleFmtData) {
            // Preamble cache HIT — reuse cached preamble format
            usedPreamble = true;
        } else {
            // Preamble cache MISS — build new preamble format.
            var fmtBuildStart = performance.now();
            var fmt = buildPreambleFormat(split.preamble);
            var fmtBuildMs = Math.round(performance.now() - fmtBuildStart);
            phaseTimings.preambleBuildMs += fmtBuildMs;
            if (fmt) {
                self._preambleFmtData = fmt;
                self._preambleHash = simpleHash(split.preamble);
                self._preambleSource = split.preamble;
                usedPreamble = true;
                preambleRebuilt = true;
                prepareExecutionContext();
                try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}
            } else {
                prepareExecutionContext();
                try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}
            }
        }

        if (usedPreamble) {
            // Write padded body to preserve SyncTeX line numbers
            var padding = "";
            for (var i = 1; i < split.preambleLineCount; i++) padding += "%\n";
            FS.writeFile(WORKROOT + "/" + self.mainfile, padding + split.body);
        }
    }

    // Write format to kpse cache — preamble format if available, else base format.
    // runMain() uses "&pdflatex" to load pdflatex.fmt via kpathsea, so swapping
    // the file in the cache transparently switches between full and preamble formats.
    var fmtToUse = usedPreamble ? self._preambleFmtData : self._fmtData;
    if (fmtToUse) {
        var formatInstallStart = performance.now();
        self.wasmtexSharedFiles.write(TEXCACHEROOT + "/wasmtex-pdftex.fmt", fmtToUse);
        texlive200_cache["10/wasmtex-pdftex.fmt"] = TEXCACHEROOT + "/wasmtex-pdftex.fmt";
        self.wasmtexSharedFiles.write(TEXCACHEROOT + "/pdflatex.fmt", fmtToUse);
        texlive200_cache["10/pdflatex.fmt"] = TEXCACHEROOT + "/pdflatex.fmt";
        // Also write to WORKROOT — open_fmt_file() tries fopen() in CWD first,
        // before falling back to kpathsea. "&pdflatex" in runMain() args tells
        // pdfTeX to look for pdflatex.fmt. Without this write, a stale base
        // pdflatex.fmt left by buildPreambleFormat() would be loaded instead.
        self.wasmtexSharedFiles.write(WORKROOT + "/pdflatex.fmt", fmtToUse);
        phaseTimings.formatInstallMs += performance.now() - formatInstallStart;
    }

    // Semantic trace: write hook file and inject \input{__strace} after \begin{document}.
    // Placed on the same line to avoid shifting line numbers (SyncTeX, error reports).
    FS.writeFile(WORKROOT + "/__strace.tex", SEMANTIC_TRACE_TEX);
    try {
        var currentSrc = FS.readFile(WORKROOT + "/" + self.mainfile, { encoding: "utf8" });
        var bdTag = "\\begin{document}";
        var bdIdx = currentSrc.indexOf(bdTag);
        if (bdIdx >= 0) {
            var afterBD = bdIdx + bdTag.length;
            var injected = currentSrc.slice(0, afterBD) + "\\input{__strace}" + currentSrc.slice(afterBD);
            FS.writeFile(WORKROOT + "/" + self.mainfile, injected);
        }
    } catch(e) {}

    // Compile via runMain() — all compilation goes through the same _main() path,
    // allowing preamble format rebuilds at any point in the session.
    writeTexmfCnf();
    var compileStart = performance.now();
    if (typeof _setPreviewPageLimit === "function") _setPreviewPageLimit(self._previewPageLimit || 0);
    var status;
    // Heap checkpoints (#81): suspend at the requested lines of the file TeX is about to
    // read and keep a resumable copy of the engine state; the run then continues.
    hcArm(data && data["checkpoints"], { usedPreamble: usedPreamble, preambleLineCount: split ? split.preambleLineCount : 0 });
    try {
        status = await runTexMain(["-interaction=nonstopmode", "-synctex=1",
                                   "-recorder", "&pdflatex", self.mainfile]);
    } catch(e) {
        if (e instanceof ExitStatus) {
            status = e.status;
        } else {
            // Emscripten abort() or other fatal error — do NOT re-throw.
            // Re-throwing skips file restore and response, hanging the host forever.
            console.error("[compile] runMain crashed: " + e);
            status = -254;
        }
    }
    hcDisarm();
    var compileMs = Math.round(performance.now() - compileStart);
    phaseTimings.texRunMs += compileMs;

    // Restore original main.tex after compilation.
    // The preamble path replaces main.tex with a padded body, and the trace
    // injection adds \input{__strace} after \begin{document}. Restore the
    // original source so recompiles (e.g. "Rerun to get cross-references right")
    // see the correct content and extractPreamble() works.
    if (texSource) {
        FS.writeFile(WORKROOT + "/" + self.mainfile, texSource);
    }

    // If preamble compile failed or produced critical errors, fall back to full compile.
    // In nonstopmode, pdfTeX can return status 0 even with massive errors (e.g. missing
    // LaTeX kernel). Detect these by checking the log for telltale error patterns.
    var preambleHasCriticalErrors = usedPreamble && (
        self.memlog.includes("normalsize is not defined") ||
        self.memlog.includes("Undefined control sequence")
    );
    if (usedPreamble && (status !== 0 || preambleHasCriticalErrors)) {
        self._preambleFmtData = null;
        self._preambleInputFiles = null;
        self._preambleHash = "";
        self._preambleSource = null;
        usedPreamble = false;

        prepareExecutionContext();
        try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}

        // Restore original file content and base format
        FS.writeFile(WORKROOT + "/" + self.mainfile, texSource);
        if (self._fmtData) {
            var fallbackFormatInstallStart = performance.now();
            self.wasmtexSharedFiles.write(TEXCACHEROOT + "/wasmtex-pdftex.fmt", self._fmtData);
            texlive200_cache["10/wasmtex-pdftex.fmt"] = TEXCACHEROOT + "/wasmtex-pdftex.fmt";
            self.wasmtexSharedFiles.write(TEXCACHEROOT + "/pdflatex.fmt", self._fmtData);
            texlive200_cache["10/pdflatex.fmt"] = TEXCACHEROOT + "/pdflatex.fmt";
            // Must also write to WORKROOT — open_fmt_file() tries fopen() in CWD first.
            // Without this, the stale preamble format left by the normal compile path
            // would be loaded instead of the base format, causing permanent failure.
            self.wasmtexSharedFiles.write(WORKROOT + "/pdflatex.fmt", self._fmtData);
            phaseTimings.formatInstallMs += performance.now() - fallbackFormatInstallStart;
        }

        writeTexmfCnf();
        var fallbackStart = performance.now();
        if (typeof _setPreviewPageLimit === "function") _setPreviewPageLimit(self._previewPageLimit || 0);
        try {
            status = await runTexMain(["-interaction=nonstopmode", "-synctex=1",
                                       "-recorder", "&pdflatex", self.mainfile]);
        } catch(e) {
            if (e instanceof ExitStatus) {
                status = e.status;
            } else {
                console.error("[compile] fallback runMain crashed: " + e);
                status = -254;
            }
        }
        phaseTimings.texRunMs += performance.now() - fallbackStart;
    }

    // Keep the original supported capacity. A failed compact run is never published;
    // promote once, retire its derived state, and repeat with the original source.
    if (status !== 0 && self._extraMemory === 0 &&
        /TeX capacity exceeded, sorry \[main memory size=/.test(self.memlog)) {
        closeFSStreams();
        cleanDir(WORKROOT);
        restoreDirectory(compactFiles);
        compactFiles = null;
        self._extraMemory = 10000000;
        self._preambleFmtData = null;
        self._preambleInputFiles = null;
        self._preambleHash = "";
        self._preambleSource = null;
        hcDrop();
        return compileLaTeXRoutine(data, routineStart, phaseTimings);
    }

    finishCompile({ routineStart: routineStart, phaseTimings: phaseTimings, usedPreamble: usedPreamble, preambleRebuilt: preambleRebuilt }, status);
}

// Post-run bookkeeping shared by a normal compile and a checkpoint resume: engine
// command scan, recorder inputs, semantic trace, PDF/SyncTeX read-back and the response.
function finishCompile(ctx, status) {
    if (self._previewPageLimit) {
        finishPagePreview(ctx, status);
        return;
    }
    var routineStart = ctx.routineStart;
    var phaseTimings = ctx.phaseTimings;
    var usedPreamble = ctx.usedPreamble;
    var preambleRebuilt = ctx.preambleRebuilt;
    var postProcessStart = performance.now();

    // Semantic Trace: extract defined commands from pdfTeX hash table.
    // Run regardless of exit status — the hash table is populated even when
    // pdfTeX returns status 1 (warnings / non-fatal errors).
    var engineCommands = null;
    var engineCommandsComplete = false;
    var engineCommandsDropped;
    try {
        ["/.commands", "/.commands-meta", "/.completion-observations"].forEach(function(path) {
            try { FS.unlink(WORKROOT + path); } catch(e2) {}
        });
        _scanHashTable();
        var cmdData = FS.readFile(WORKROOT + "/.commands", { encoding: "utf8" });
        if (cmdData && cmdData.length > 0) {
            engineCommands = cmdData.trimEnd().split("\n");
        } else {
            engineCommands = [];
        }
        try { FS.unlink(WORKROOT + "/.commands"); } catch(e2) {}
    } catch(e) {}
    try {
        var commandMeta = FS.readFile(WORKROOT + "/.commands-meta", { encoding: "utf8" });
        var trimmedCommandMeta = commandMeta.trim();
        var parsedCommandDropped = /^\d+$/.test(trimmedCommandMeta)
            ? Number(trimmedCommandMeta)
            : Number.NaN;
        if (Number.isSafeInteger(parsedCommandDropped) && parsedCommandDropped >= 0) {
            engineCommandsDropped = parsedCommandDropped;
            engineCommandsComplete = parsedCommandDropped === 0;
        }
        try { FS.unlink(WORKROOT + "/.commands-meta"); } catch(e2) {}
    } catch(e) {}

    // Bounded runtime completion evidence (counters, colors, key families) emitted
    // by the same read-only post-compile hash scan. Older engine cores omit the file;
    // the host then marks those snapshot fields explicitly unsupported.
    var completionObservations = null;
    try {
        var observationData = FS.readFile(WORKROOT + "/.completion-observations", { encoding: "utf8" });
        if (observationData && observationData.length > 0) {
            completionObservations = observationData.trimEnd().split("\n");
        } else {
            completionObservations = [];
        }
        try { FS.unlink(WORKROOT + "/.completion-observations"); } catch(e2) {}
    } catch(e) {}

    // Read .fls (file recorder output) to discover every engine input. A cached
    // preamble format hides its reads from the body pass, so union the recorder
    // list captured when that exact preamble snapshot was built.
    var baseName = jobNameForMain(self.mainfile);
    var bodyInputFiles = readRecorderInputs(baseName);
    var inputFiles = usedPreamble
        ? mergeRecorderInputs(self._preambleInputFiles, bodyInputFiles)
        : bodyInputFiles;
    var inputFilesComplete = inputFiles !== null;

    // Read .trace (semantic trace output from \label/\ref hooks).
    var semanticTrace = null;
    try {
        var traceData = FS.readFile(WORKROOT + "/" + baseName + ".trace", { encoding: "utf8" });
        if (traceData && traceData.length > 0) {
            semanticTrace = traceData;
        }
        try { FS.unlink(WORKROOT + "/" + baseName + ".trace"); } catch(e2) {}
    } catch(e) {}

    // pdfTeX exit code 0 = success, 1 = completed with warnings/errors.
    // Both can produce valid PDF output, so try to read it for either.
    if (status === 0 || status === 1) {
        var pdfArrayBuffer = null;

        _compileBibtex();

        var pdfPath = WORKROOT + "/" + baseName + ".pdf";

        try {
            pdfArrayBuffer = FS.readFile(pdfPath, { encoding: "binary" });
        } catch(err) {
            self.postMessage({
                "result": "failed",
                "status": status,
                "log": self.memlog,
                "cmd": "compile",
                "engineCommands": engineCommands,
                "engineCommandsComplete": engineCommandsComplete,
                "engineCommandsDropped": engineCommandsDropped,
                "completionObservations": completionObservations,
                "inputFiles": inputFiles,
                "inputFilesComplete": inputFilesComplete,
                "semanticTrace": semanticTrace
            });
            return;
        }

        // SyncTeX extraction
        var synctexData = null;
        var synctexPath = WORKROOT + "/" + baseName + ".synctex";
        var synctexGzPath = WORKROOT + "/" + baseName + ".synctex.gz";

        try {
            synctexData = FS.readFile(synctexPath, { encoding: "binary" });
        } catch(e) {
            try {
                synctexData = FS.readFile(synctexGzPath, { encoding: "binary" });
            } catch(e2) {}
        }

        var response = {
            "result": "ok",
            "status": status,
            "log": self.memlog,
            "pdf": pdfArrayBuffer.buffer,
            "cmd": "compile",
            "preambleSnapshot": usedPreamble,
            "preambleRebuilt": preambleRebuilt,
            "phaseTimings": phaseTimings,
            "engineCommands": engineCommands,
            "engineCommandsComplete": engineCommandsComplete,
            "engineCommandsDropped": engineCommandsDropped,
            "completionObservations": completionObservations,
            "inputFiles": inputFiles,
            "inputFilesComplete": inputFilesComplete,
            "semanticTrace": semanticTrace,
            "heapCheckpoints": hcTaken(),
            "heapCheckpointRetention": hcRetention()
        };

        var transferables = [pdfArrayBuffer.buffer];

        if (synctexData !== null) {
            response["synctex"] = synctexData.buffer;
            transferables.push(synctexData.buffer);
        }

        if (self._fmtBuiltThisSession) {
            var fmtCopy = new Uint8Array(self._fmtData);
            response["format"] = fmtCopy.buffer;
            transferables.push(fmtCopy.buffer);
            self._fmtBuiltThisSession = false;
        }

        if (preambleRebuilt && self._preambleFmtData) {
            var preambleExportStart = performance.now();
            var preambleCopy = new Uint8Array(self._preambleFmtData);
            response["preambleFormat"] = preambleCopy.buffer;
            response["preambleHash"] = self._preambleHash;
            response["preambleInputFiles"] = self._preambleInputFiles || [];
            transferables.push(preambleCopy.buffer);
            phaseTimings.preambleExportMs += performance.now() - preambleExportStart;
        }

        phaseTimings.heapSizeBytes = wasmMemory.buffer.byteLength;
        phaseTimings.postProcessMs = performance.now() - postProcessStart;
        phaseTimings.workerTotalMs = performance.now() - routineStart;

        self.postMessage(response, transferables);

    } else {
        phaseTimings.heapSizeBytes = wasmMemory.buffer.byteLength;
        phaseTimings.postProcessMs = performance.now() - postProcessStart;
        phaseTimings.workerTotalMs = performance.now() - routineStart;
        self.postMessage({
            "result": "failed",
            "status": status,
            "log": self.memlog,
            "cmd": "compile",
            "preambleSnapshot": false,
            "preambleRebuilt": preambleRebuilt,
            "phaseTimings": phaseTimings,
            "engineCommands": engineCommands,
            "engineCommandsComplete": engineCommandsComplete,
            "engineCommandsDropped": engineCommandsDropped,
            "completionObservations": completionObservations,
            "inputFiles": inputFiles,
            "inputFilesComplete": false,
            "semanticTrace": semanticTrace
        });
    }
}

function compileFormatRoutine() {
    prepareExecutionContext();
    writeTexmfCnf(true);

    // kpathsea resolves argv[0] to select the e-TeX-enabled INITEX program.
    try { FS.writeFile(WORKROOT + "/pdfetex", ""); } catch(e) {}

    // Same ExitStatus handling as compileLaTeXRoutine
    var status;
    try {
        status = _compileFormat();
    } catch(e) {
        if (e instanceof ExitStatus) {
            status = e.status;
        } else {
            console.error("[compile] compileFormat crashed: " + e);
            status = -254;
        }
    }

    if (status === 0) {
        var fmtArrayBuffer = null;
        try {
            var fmtPath = WORKROOT + "/pdflatex.fmt";
            fmtArrayBuffer = FS.readFile(fmtPath, { encoding: "binary" });
        } catch(err) {
            status = -253;
            self.postMessage({
                "result": "failed",
                "status": status,
                "log": self.memlog,
                "cmd": "compile"
            });
            return;
        }
        self.postMessage({
            "result": "ok",
            "status": status,
            "log": self.memlog,
            "pdf": fmtArrayBuffer.buffer,
            "cmd": "compile"
        }, [fmtArrayBuffer.buffer]);
    } else {
        self.postMessage({
            "result": "failed",
            "status": status,
            "log": self.memlog,
            "cmd": "compile"
        });
    }
}

// --- Incremental compile: mid-document checkpoints (#55) ---------------------
//
// Generalizes the preamble snapshot to ANY page boundary. buildCheckpointRoutine
// runs `head + \dump` in INITEX, producing (a) a bootable format that captures the
// engine state at the boundary (counters, macros, fonts, and the .aux label table
// read at \begin{document}) and (b) the head PDF (pages up to the boundary).
// compileFromCheckpointRoutine boots that format and typesets only the tail; the
// host splices headPDF + tailPDF. The head MUST end at an existing page break
// (\clearpage/\newpage) so pagination matches a full compile.

function buildCheckpointRoutine(data) {
    var headText = data["headText"] || "";
    var msgId = data["msgId"];
    prepareExecutionContext();
    writeTexmfCnf(true);
    try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}

    // Base format is required for -ini "&pdflatex".
    if (self._fmtData) {
        self.wasmtexSharedFiles.write(TEXCACHEROOT + "/pdflatex.fmt", self._fmtData);
        texlive200_cache["10/pdflatex.fmt"] = TEXCACHEROOT + "/pdflatex.fmt";
        self.wasmtexSharedFiles.write(WORKROOT + "/pdflatex.fmt", self._fmtData);
    }

    // Seed the checkpoint jobname's .aux from the last full compile so the head's
    // \begin{document} loads cross-reference labels into the dumped state.
    try {
        var mainAux = FS.readFile(WORKROOT + "/main.aux", { encoding: "binary" });
        FS.writeFile(WORKROOT + "/_checkpoint.aux", mainAux);
    } catch(e) {}

    FS.writeFile(WORKROOT + "/_checkpoint.tex", headText + "\n\\dump\n");
    var status;
    try {
        status = runMain("pdflatex", ["-ini", "-interaction=nonstopmode", "&pdflatex", "_checkpoint.tex"]);
    } catch(e) { status = (e instanceof ExitStatus) ? e.status : -254; }

    var fmt = null, headPdf = null;
    try { fmt = FS.readFile(WORKROOT + "/_checkpoint.fmt", { encoding: "binary" }); } catch(e) {}
    try { headPdf = FS.readFile(WORKROOT + "/_checkpoint.pdf", { encoding: "binary" }); } catch(e) {}
    // A format much smaller than the base means the dump failed (e.g. broken head).
    if (fmt && self._fmtData && fmt.length < self._fmtData.length * 0.5) fmt = null;

    var resp = { "result": fmt ? "ok" : "failed", "cmd": "buildcheckpoint", "status": status, "log": self.memlog };
    if (msgId) resp["msgId"] = msgId;
    var tr = [];
    if (fmt) { resp["fmt"] = fmt.buffer; tr.push(fmt.buffer); }
    if (headPdf) { resp["headPdf"] = headPdf.buffer; tr.push(headPdf.buffer); }
    self.postMessage(resp, tr);
}

function compileFromCheckpointRoutine(data) {
    var msgId = data["msgId"];
    prepareExecutionContext();
    try { FS.writeFile(WORKROOT + "/pdflatex", ""); } catch(e) {}

    var fmtU8 = new Uint8Array(data["fmt"]);
    self.wasmtexSharedFiles.write(TEXCACHEROOT + "/pdflatex.fmt", fmtU8);
    texlive200_cache["10/pdflatex.fmt"] = TEXCACHEROOT + "/pdflatex.fmt";
    self.wasmtexSharedFiles.write(WORKROOT + "/pdflatex.fmt", fmtU8);

    FS.writeFile(WORKROOT + "/tail.tex", data["tailText"] || "");
    // \end{document} reads tail.aux; provide the prior main.aux so it completes and
    // its rerun-check passes. Labels are already baked into the booted format.
    try {
        var aux = FS.readFile(WORKROOT + "/main.aux", { encoding: "binary" });
        FS.writeFile(WORKROOT + "/tail.aux", aux);
    } catch(e) {}

    writeTexmfCnf(true);
    var status;
    try {
        status = runMain("pdflatex", ["-interaction=nonstopmode", "-synctex=1", "&pdflatex", "tail.tex"]);
    } catch(e) { status = (e instanceof ExitStatus) ? e.status : -254; }

    var pdf = null;
    try { pdf = FS.readFile(WORKROOT + "/tail.pdf", { encoding: "binary" }); } catch(e) {}
    var resp = {
        "result": (pdf && (status === 0 || status === 1)) ? "ok" : "failed",
        "cmd": "compilefromcheckpoint", "status": status, "log": self.memlog
    };
    if (msgId) resp["msgId"] = msgId;
    var tr = [];
    if (pdf) { resp["pdf"] = pdf.buffer; tr.push(pdf.buffer); }
    var sx = null;
    try { sx = FS.readFile(WORKROOT + "/tail.synctex", { encoding: "binary" }); }
    catch(e) { try { sx = FS.readFile(WORKROOT + "/tail.synctex.gz", { encoding: "binary" }); } catch(e2) {} }
    if (sx) { resp["synctex"] = sx.buffer; tr.push(sx.buffer); }
    self.postMessage(resp, tr);
}

// --- File I/O routines -------------------------------------------------------

function mkdirRoutine(dirname) {
    var path = WORKROOT + "/" + dirname;
    try {
        FS.mkdir(path);
    } catch(err) {
        // The host repeats mkdir on every sync; an existing directory is fine.
        var stat = null;
        try { stat = FS.stat(path); } catch(e) {}
        if (!stat || !FS.isDir(stat.mode)) {
            console.error("Not able to mkdir " + dirname);
            self.postMessage({ "result": "failed", "cmd": "mkdir" });
            return;
        }
    }
    self.postMessage({ "result": "ok", "cmd": "mkdir" });
}

function writeFileRoutine(filename, content) {
    try {
        // A cached format can embed project files read by the preamble. Invalidate
        // only when one of those recorded inputs changes; main.tex body edits keep
        // using the preamble hash fast path, and unrelated/body-only files do not
        // force a costly snapshot rebuild.
        invalidatePreambleForWrite(filename);
        FS.writeFile(WORKROOT + "/" + filename, content);
        hcNoteHostWrite(filename, content);
        self.postMessage({ "result": "ok", "cmd": "writefile" });
    } catch(err) {
        console.error("Unable to write file " + filename);
        self.postMessage({ "result": "failed", "cmd": "writefile" });
    }
}

function setTexliveEndpoint(url) {
    if (url) {
        if (!url.endsWith("/")) {
            url += "/";
        }
        self.texlive_endpoint = url;
    }
}

// --- Message handler ---------------------------------------------------------
//
// This is the main entry point for the worker. The host sends commands via
// postMessage, and we dispatch them to the appropriate routine.
//
// The WasmTex protocol includes one
// addition: the compile response now includes a "synctex" field containing
// the raw SyncTeX data (when available).

self["onmessage"] = function(ev) {
    var data = ev["data"];
    var cmd = data["cmd"];
    if (data.checkpointBudget && Number.isSafeInteger(data.checkpointBudget.maxBytes) &&
        data.checkpointBudget.maxBytes >= 0 && Number.isSafeInteger(data.checkpointBudget.maxCount) &&
        data.checkpointBudget.maxCount >= 0 && data.checkpointBudget.maxCount <= 64) {
        self._hc.budget = data.checkpointBudget;
    }

    if (cmd === "exportpagepreview") {
        exportPagePreviewRoutine(data);
    } else if (cmd === "importpagepreview") {
        var port = data.previewPort;
        if (port) {
            port.onmessage = function(e) { port.close(); importPagePreviewRoutine(e.data); };
            port.onmessageerror = function() { port.close(); importPagePreviewRoutine(null); };
        } else importPagePreviewRoutine(data.previewState);
    } else if (self._pagePreviewOnly && (cmd === "compilelatex" || cmd === "compileheapcheckpoint" || cmd === "compileformat")) {
        self.postMessage({ "result": "failed", "cmd": "compile", "log": "A page-preview fork cannot compile a canonical document" });
    } else if (cmd === "compilepagepreview") {
        compilePagePreviewRoutine(data).catch(function(e) { hcReportCrash("compile", e); });
    } else if (cmd === "compilelatex") {
        compileLaTeXRoutine(data).catch(function(e) { hcReportCrash("compile", e); });
    } else if (cmd === "compileheapcheckpoint") {
        compileFromHeapCheckpointRoutine(data).catch(function(e) { hcReportCrash("compile", e); });
    } else if (cmd === "dropheapcheckpoints") {
        hcDrop(data["ids"]);
        self.postMessage({ "result": "ok", "cmd": "dropheapcheckpoints" });
    } else if (cmd === "compileformat") {
        compileFormatRoutine();
    } else if (cmd === "settexliveurl") {
        setTexliveEndpoint(data["url"]);
    } else if (cmd === "mkdir") {
        mkdirRoutine(data["url"]);
    } else if (cmd === "writefile") {
        writeFileRoutine(data["url"], data["src"]);
    } else if (cmd === "setmainfile") {
        self.mainfile = data["url"];
    } else if (cmd === "loadformat") {
        // Pre-load a format file (.fmt).
        var fmtData = new Uint8Array(data["data"]);
        self._fmtData = fmtData;
        self._fmtIsNative = true;
        self.postMessage({ "result": "ok", "cmd": "loadformat" });
    } else if (cmd === "preloadtransport") {
        texliveTransport = Object.create(null);
        var transportFiles = data["files"] || [];
        for (var ti = 0; ti < transportFiles.length; ti++) {
            var transportFile = transportFiles[ti];
            texliveTransport[transportFile.format + "/" + transportFile.filename] = transportFile;
        }
        self.postMessage({ "result": "ok", "cmd": "preloadtransport", "msgId": data["msgId"] });
    } else if (cmd === "preloadtexlive") {
        // Pre-load a texlive file from main thread (avoids sync XHR on first compile).
        // data: {format, filename, data: ArrayBuffer, msgId}
        var format = data["format"];
        var filename = data["filename"];
        var fileData = new Uint8Array(data["data"]);
        var msgId = data["msgId"];
        var cacheKey = format + "/" + filename;
        // Same on-disk name as the fetch path: TEXCACHEROOT is flat, so a TFM
        // (format 3) and a VF (format 33) requested under the same bare name
        // (e.g. `ptmr7t`) must not overwrite each other. Without the extension
        // normalization a preloaded/rehydrated VF clobbers the TFM and pdfTeX
        // fails with "Bad metric (TFM) file".
        var savepath = TEXCACHEROOT + "/" + cacheFileName(format, filename);
        FS.writeFile(savepath, fileData);
        texlive200_cache[cacheKey] = savepath;
        texlive200_source[cacheKey] = data["source"] === "persistent-cache"
            ? "persistent-cache" : "warmup-cache";
        delete texlive404_cache[cacheKey];
        delete texlive404_source[cacheKey];
        if (format === 10) {
            FS.writeFile(WORKROOT + "/" + filename, fileData);
        }
        self.postMessage({ "result": "ok", "cmd": "preloadtexlive", "msgId": msgId });
    } else if (cmd === "loadbloom") {
        // Load bloom filter for CDN existence checks.
        // Binary format: [4B magic "BF01"] [1B k] [4B m big-endian] [ceil(m/8)B bits]
        var bloomData = new Uint8Array(data["data"]);
        if (bloomData.length >= 9) {
            // Verify magic bytes "BF01"
            if (bloomData[0] === 0x42 && bloomData[1] === 0x46 &&
                bloomData[2] === 0x30 && bloomData[3] === 0x31) {
                bloom_k = bloomData[4];
                bloom_m = (bloomData[5] << 24) | (bloomData[6] << 16) |
                          (bloomData[7] << 8) | bloomData[8];
                bloom_bits = bloomData.subarray(9);
            } else {
                console.warn("[bloom] invalid magic bytes, ignoring");
            }
        }
    } else if (cmd === "preload404") {
        // Batch-inject known 404 entries into the cache to avoid wasted sync XHR.
        var entries = data["entries"];
        msgId = data["msgId"];
        for (var i = 0; i < entries.length; i++) {
            cacheKey = entries[i].format + "/" + entries[i].filename;
            if (!(cacheKey in texlive200_cache)) {
                texlive404_cache[cacheKey] = 1;
                texlive404_source[cacheKey] = data["source"] === "durable-negative"
                    ? "durable-negative" : "warmup-negative";
            }
        }
        self.postMessage({ "result": "ok", "cmd": "preload404", "msgId": msgId });
    } else if (cmd === "grace") {
        self.close();
    } else if (cmd === "readfile") {
        // Read a file from the virtual filesystem and return its contents.
        try {
            var d = FS.readFile(
                WORKROOT + "/" + data["url"],
                { encoding: data["encoding"] || "utf8" }
            );
            self.postMessage({
                "result": "ok",
                "cmd": "readfile",
                "url": data["url"],
                "data": d
            });
        } catch(e) {
            self.postMessage({
                "result": "failed",
                "cmd": "readfile",
                "url": data["url"]
            });
        }
    } else if (cmd === "setpreamblesnapshot") {
        // Host opt-out toggle for precompiled preamble snapshots.
        // When disabled, every compile re-runs the full preamble (no .fmt reuse).
        self._preambleSnapshotEnabled = data["enabled"] !== false;
        if (!self._preambleSnapshotEnabled) {
            // Drop any cached preamble format so re-enabling rebuilds it cleanly.
            self._preambleFmtData = null;
            self._preambleInputFiles = null;
            self._preambleHash = "";
            self._preambleSource = null;
        }
        self.postMessage({ "result": "ok", "cmd": "setpreamblesnapshot" });
    } else if (cmd === "loadpreamblesnapshot") {
        var preambleFormat = data["format"] ? new Uint8Array(data["format"]) : null;
        var preambleHash = data["hash"];
        var preambleSource = data["source"];
        // The host binds this exact text to the durable SHA-256 key and dependencies.
        // Old callers without text evidence safely miss and rebuild on first compile.
        var preambleInputs = data["inputFiles"];
        var validPreamble = self._preambleSnapshotEnabled && preambleFormat &&
            self._fmtData && preambleFormat.length >= self._fmtData.length * 0.5 &&
            typeof preambleHash === "string" && preambleHash.length > 0 &&
            typeof preambleSource === "string" && simpleHash(preambleSource) === preambleHash &&
            Array.isArray(preambleInputs);
        if (validPreamble) {
            self._preambleFmtData = preambleFormat;
            self._preambleHash = preambleHash;
            self._preambleSource = preambleSource;
            self._preambleInputFiles = preambleInputs.slice();
        }
        self.postMessage({
            "result": validPreamble ? "ok" : "failed",
            "cmd": "loadpreamblesnapshot"
        });
    } else if (cmd === "dumpcache") {
        // Export every TeX Live file fetched/preloaded this session so the host
        // can persist it (built-in persistent cache). Keys in texlive200_cache
        // are "<format>/<requested-name>"; values are paths in the in-memory FS.
        var dumpId = data["msgId"];
        var dumpFiles = [];
        var dumpTransfer = [];
        for (var ck in texlive200_cache) {
            var slash = ck.indexOf("/");
            if (slash < 0) continue;
            var dfmt = parseInt(ck.substring(0, slash), 10);
            var dname = ck.substring(slash + 1);
            // Skip format files (.fmt, format 10): the base format is reloaded
            // from the engine bundle each session and the preamble format is
            // project-specific — persisting either is useless and the multi-MB
            // blob would only churn eviction of genuinely-fetched TeX Live files.
            if (dfmt === 10) continue;
            try {
                var fbuf = FS.readFile(texlive200_cache[ck], { encoding: "binary" });
                // Copy into a standalone ArrayBuffer so transferring it does not
                // detach the worker's own in-memory FS data.
                var fcopy = new Uint8Array(fbuf.length);
                fcopy.set(fbuf);
                dumpFiles.push({ "format": dfmt, "filename": dname, "data": fcopy.buffer });
                dumpTransfer.push(fcopy.buffer);
            } catch (e) {}
        }
        var dumpNotFound = [];
        for (var nk in texlive404_cache) {
            var ns = nk.indexOf("/");
            if (ns < 0) continue;
            dumpNotFound.push({ "format": parseInt(nk.substring(0, ns), 10), "filename": nk.substring(ns + 1) });
        }
        self.postMessage(
            { "result": "ok", "cmd": "dumpcache", "msgId": dumpId, "files": dumpFiles, "notFound": dumpNotFound },
            dumpTransfer
        );
    } else if (cmd === "flushcache") {
        Module.fmtDecodeCache = null;
        cleanDir(WORKROOT);
        hcReset();
        // A snapshot can embed project-local inputs. It must never survive a
        // project replacement whose preamble text happens to hash identically.
        self._preambleFmtData = null;
        self._preambleInputFiles = null;
        self._preambleHash = "";
        self._preambleSource = null;
    } else if (cmd === "buildcheckpoint") {
        buildCheckpointRoutine(data);
    } else if (cmd === "compilefromcheckpoint") {
        compileFromCheckpointRoutine(data);
    } else {
        console.error("Unknown command " + cmd);
    }
};

self.kpse_find_file_impl = kpse_find_file_impl;
self.kpse_find_pk_impl = kpse_find_pk_impl;

// A bounded page preview is a disposable branch of the current project. Its
// auxiliary files must never seed a later full compile or an export.
async function compilePagePreviewRoutine(data) {
    var limit = data["pageLimit"];
    if (typeof _setPreviewPageLimit !== "function" || !Number.isSafeInteger(limit) || limit < 1 || limit > 10000) {
        throw new Error("unsupported page preview");
    }
    var saved = snapshotDirectory(WORKROOT);
    self._previewPageLimit = limit;
    try {
        if (data["id"]) await compileFromHeapCheckpointRoutine(data);
        else await compileLaTeXRoutine(data);
    } finally {
        self._previewPageLimit = 0;
        _setPreviewPageLimit(0);
        closeFSStreams();
        cleanDir(WORKROOT);
        restoreDirectory(saved);
    }
}

function finishPagePreview(ctx, status) {
    var base = WORKROOT + "/" + jobNameForMain(self.mainfile);
    var pdf = null, synctex = null;
    if (status === 0 || status === 1) {
        try { pdf = FS.readFile(base + ".pdf", { encoding: "binary" }); } catch(e) {}
        try { synctex = FS.readFile(base + ".synctex", { encoding: "binary" }); } catch(e) {
            try { synctex = FS.readFile(base + ".synctex.gz", { encoding: "binary" }); } catch(e2) {}
        }
    }
    ctx.phaseTimings.workerTotalMs = performance.now() - ctx.routineStart;
    var response = { cmd: "compile", result: pdf ? "ok" : "failed", status: status,
        log: self.memlog, phaseTimings: ctx.phaseTimings };
    var transfer = [];
    if (pdf) { response.pdf = pdf.buffer; transfer.push(pdf.buffer); }
    if (synctex) { response.synctex = synctex.buffer; transfer.push(synctex.buffer); }
    self.postMessage(response, transfer);
}

// A preview fork is a host-local copy of one checkpoint under this exact worker
// URL/build. It cannot become a canonical compiler or accept portable heap files.
// Keep the original buffers: the owning compiler continues using its checkpoint.
function exportPagePreviewRoutine(data) {
    var snap = self._hc.checkpoints[data["id"]];
    if (!hcSupported() || !snap || self._pagePreviewOnly || snap.image.length > 512 * 1024 * 1024) {
        self.postMessage({ result: "failed", cmd: "exportpagepreview" });
        return;
    }
    var snapshots = [snap], fallback = self._hc.checkpoints[data["fallbackId"]];
    var cacheBytes = 0;
    (function count(dir) {
        FS.readdir(dir).forEach(function(name) {
            if (name === "." || name === "..") return;
            var path = dir + "/" + name, stat = FS.stat(path);
            if (FS.isDir(stat.mode)) count(path); else cacheBytes += stat.size;
        });
    })(TEXCACHEROOT);
    var measure = hcMeter(), limit = 192 * 1024 * 1024 - cacheBytes;
    if (measure(snap) > limit) {
        self.postMessage({ result: "failed", cmd: "exportpagepreview" });
        return;
    }
    if (fallback && fallback !== snap && fallback.image.length <= 512 * 1024 * 1024 &&
        measure(fallback) <= limit) snapshots.push(fallback);
    var state = {
        version: snapshots.length > 1 ? 2 : 1, snapshots: snapshots, worker: self.location.href, endpoint: self.texlive_endpoint,
        dataPtr: self._hc.dataPtr, snapshot: snap, mainfile: self.mainfile,
        hostWrites: self._hc.hostWrites, cacheFiles: snapshotDirectory(TEXCACHEROOT),
        positive: texlive200_cache, negative: texlive404_cache,
        positiveSources: texlive200_source, negativeSources: texlive404_source,
        bloom: { bits: bloom_bits, k: bloom_k, m: bloom_m }
    };
    var reply = { result: "ok", cmd: "exportpagepreview", checkpointIds: snapshots.map(function(cp) { return cp.id; }) };
    if (data.previewPort) {
        try { data.previewPort.postMessage(state); }
        catch (_) { reply.result = "failed"; }
        reply.previewSender = data.previewPort;
        return self.postMessage(reply, [data.previewPort]);
    } else reply.previewState = state;
    self.postMessage(reply);
}

// Structured clone preserves shared block/file identity across these states.
function hcMeter(cache) {
    var buffers = new Set(), bytes = 0;
    function add(data) {
        var n = buffers.size;
        buffers.add(data);
        if (buffers.size > n) bytes += data.byteLength;
    }
    if (cache) cache.forEach(function(f) { if (f.data) add(f.data); });
    return function(cp) {
        var pages = cp.image.pages;
        for (var i = 0; i < pages.length; i++) add(pages[i].data);
        Object.values(cp.fs.files).forEach(add);
        return bytes;
    };
}

function importPagePreviewRoutine(state) {
    try {
        if (!state || (state.version !== 1 && state.version !== 2) || state.worker !== self.location.href ||
            state.endpoint !== self.texlive_endpoint || state.dataPtr !== self._hc.dataPtr ||
            !hcSupported() || !state.snapshot || !state.snapshot.image ||
            !Number.isSafeInteger(state.snapshot.image.length) || state.snapshot.image.length < HC_PAGE ||
            state.snapshot.image.length > 512 * 1024 * 1024) {
            throw new Error("incompatible page-preview checkpoint");
        }
        var snapshots = state.version === 2 ? state.snapshots : [state.snapshot];
        if (!Array.isArray(snapshots) || snapshots.length !== (state.version === 2 ? 2 : 1) ||
            snapshots[0].id !== state.snapshot.id || snapshots.some(function(cp) {
                return !cp.image || !Number.isSafeInteger(cp.image.length) ||
                    cp.image.length < HC_PAGE || cp.image.length > 512 * 1024 * 1024;
            }) || snapshots.map(hcMeter(state.cacheFiles)).pop() > 192 * 1024 * 1024) {
            throw new Error("invalid page-preview checkpoint set");
        }
        // Packages and cached misses are part of lookup semantics, not a new
        // preload set. Copy the parent's actual filesystem and lookup state.
        cleanDir(TEXCACHEROOT);
        restoreDirectory(state.cacheFiles);
        texlive200_cache = state.positive;
        texlive404_cache = state.negative;
        texlive200_source = state.positiveSources;
        texlive404_source = state.negativeSources;
        bloom_bits = state.bloom.bits;
        bloom_k = state.bloom.k;
        bloom_m = state.bloom.m;
        self.mainfile = state.mainfile;
        self._hc.hostWrites = state.hostWrites;
        self._hc.checkpoints = {};
        snapshots.forEach(function(cp) { self._hc.checkpoints[cp.id] = cp; });
        hcInstallReadHook();
        FS.chdir(WORKROOT);
        self._pagePreviewOnly = true;
        self.postMessage({ result: "ok", cmd: "importpagepreview" });
    } catch (error) {
        self.postMessage({ result: "failed", cmd: "importpagepreview", log: String(error) });
    }
}

// --- Heap checkpoints (#81) ---------------------------------------------------
//
// Only on the Asyncify engine build. TeX's read of the main file is cut short at a
// requested byte offset; the read at that offset calls Asyncify.handleSleep, which
// unwinds the whole call stack into linear memory. At that moment the engine state
// is "memory + a few JS-side pieces" and a copy of it is a checkpoint that can be
// restored ANY number of times: restore, rewind, and TeX continues reading the
// (new) tail of the file, writing the PDF and SyncTeX to the end itself.
//
// Checkpoints are keyed by host-provided ids; the host decides where they go and
// when a source edit may resume from one (the bytes before the offset must be
// unchanged, and so must every project file TeX had opened by then).

var HC_PAGE = 65536;
self._hc = {
    checkpoints: {},      // id -> snapshot
    armed: [],            // [{id, line, offset, node}] sorted by offset, for the run in progress
    taken: [],            // [{id, line, bytes, ms}] taken during the run in progress
    pending: null,        // {wakeUp, cp} of the suspended run
    resuming: null,       // {node} while a fork's first read must stop the rewind
    hookInstalled: false,
    dataPtr: 0,           // preallocated Asyncify data buffer
    hostWrites: {},       // path -> latest content the host wrote (re-applied after a restore)
    transform: null,      // how the main file was rewritten for the run in progress
    budget: { maxCount: 4, maxBytes: 320 * 1024 * 1024 },
    tick: 0
};

function hcSupported() {
    return typeof Asyncify !== "undefined" && typeof _asyncify_start_rewind === "function";
}

function hcReset() {
    self._hc.checkpoints = {};
    self._hc.hostWrites = {};
}

function hcNoteHostWrite(filename, content) {
    self._hc.hostWrites[filename] = content;
}

function hcReportCrash(cmd, e) {
    console.error("[heap-checkpoint] " + (e && e.stack || e));
    self.postMessage({ "result": "failed", "status": -254, "log": self.memlog + "\n" + String(e), "cmd": cmd });
}

function hcTaken() {
    return self._hc.taken.filter(function(record) { return !!self._hc.checkpoints[record.id]; });
}

// The worker owns actual backing allocations. The SDK owns source validity;
// summing individual sparse-image lengths there would double-count shared data.
function hcRetention() {
    var held = self._hc.checkpoints;
    return { ids: Object.keys(held), bytes: Object.values(held).map(hcMeter()).pop() || 0 };
}

function hcEnforceBudget() {
    var budget = self._hc.budget, held = self._hc.checkpoints, bound = 0;
    var ids = Object.keys(held).sort(function(a, b) { return held[a].used - held[b].used; });
    while (ids.length > budget.maxCount) delete held[ids.shift()];
    ids.forEach(function(id) {
        var cp = held[id];
        bound += cp.image.bytes;
        Object.values(cp.fs.files).forEach(function(f) { bound += f.byteLength; });
    });
    if (bound <= budget.maxBytes) return;
    // Newest first: every longer prefix includes the same allocations.
    var meter = hcMeter(), i = ids.length - 1;
    while (i >= 0 && meter(held[ids[i]]) <= budget.maxBytes) i--;
    for (; i >= 0; i--) delete held[ids[i]];
}

function hcDrop(ids) {
    if (!ids) { self._hc.checkpoints = {}; return; }
    for (var i = 0; i < ids.length; i++) delete self._hc.checkpoints[ids[i]];
}

function hcLineOffset(text, line) {
    if (line <= 1) return 0;
    var at = -1;
    for (var n = 1; n < line; n++) {
        at = text.indexOf("\n", at + 1);
        if (at < 0) return -1;
    }
    return new TextEncoder().encode(text.substring(0, at + 1)).length;
}

function hcEnsureDataBuffer() {
    if (!self._hc.dataPtr) {
        // Reserve the buffer before the initialization snapshot captures malloc state.
        // Otherwise a full reset frees it behind the JS pointer and TeX can reuse it.
        var ptr = _malloc(12 + Asyncify.StackSize);
        self._hc.dataPtr = ptr;
        Asyncify.allocateData = function() {
            Asyncify.setDataHeader(ptr, ptr + 12, Asyncify.StackSize);
            Asyncify.setDataRewindFunc(ptr);
            return ptr;
        };
        // Resolve Emscripten's self-replacing lazy export before wrapping it.
        _free(0);
        var origFree = _free;
        _free = function(p) { if (p === ptr) return; return origFree(p); };
    }
}

// Arm checkpoints for the run about to start. `checkpoints` is [{id, line}] in the
// host's line numbering, which every rewrite of the main file preserves.
function hcArm(checkpoints, transform) {
    self._hc.armed = [];
    self._hc.taken = [];
    self._hc.transform = transform || null;
    self._hc.readInputs = {};
    self._hc.readExtents = {};
    if (!checkpoints || !checkpoints.length || !hcSupported()) return;
    hcInstallReadHook();
    hcEnsureDataBuffer();
    var seen = {}, armed = [], sources = {};
    for (var i = 0; i < checkpoints.length; i++) {
        var cp = checkpoints[i];
        var relative = cp.path === undefined ? self.mainfile : cp.path;
        if (typeof relative !== "string" || relative[0] === "/" || relative.split("/").some(function(p) { return !p || p === "." || p === ".."; })) continue;
        var path = WORKROOT + "/" + relative;
        var text, node;
        try {
            if (!sources[path]) sources[path] = { text: FS.readFile(path, { encoding: "utf8" }), node: FS.lookupPath(path).node };
            text = sources[path].text; node = sources[path].node;
        } catch(e) { continue; }
        var offset = hcLineOffset(text, cp.line);
        var key = path + ":" + offset;
        if (offset < 0 || seen[key]) continue;
        seen[key] = true;
        armed.push({ id: cp.id, line: cp.line, path: relative, offset: offset, node: node });
    }
    self._hc.armed = armed.sort(function(a, b) { return a.offset - b.offset; });
}

function hcDisarm() {
    self._hc.armed = [];
    self._hc.resuming = null;
}

function hcInstallReadHook() {
    if (self._hc.hookInstalled) return;
    self._hc.hookInstalled = true;
    var origRead = FS.read;
    FS.read = function(stream, buffer, offset, length, position) {
        // While unwinding, serve nothing: fd_read's iov loop would otherwise keep
        // reading and advance the stream past the checkpoint.
        if (Asyncify.state === Asyncify.State.Unwinding) return 0;
        if (length === 0) return origRead.call(FS, stream, buffer, offset, length, position);
        if (self._hc.trackingInputs && stream.path) self._hc.readInputs[stream.path] = true;
        // A resumed fork: the rewound import call must stop the rewind before it reads.
        var rs = self._hc.resuming;
        if (rs && Asyncify.state === Asyncify.State.Rewinding && stream.node === rs.node) {
            Asyncify.handleSleep(function() {});
            self._hc.resuming = null;
        }
        var armed = self._hc.armed;
        var pos = (typeof position === "undefined") ? stream.position : position;
        var armIndex;
        while ((armIndex = armed.findIndex(function(cp) { return cp.node === stream.node; })) >= 0) {
            var cp = armed[armIndex];
            if (pos < cp.offset && pos + length > cp.offset) {
                length = cp.offset - pos;              // stop exactly at the checkpoint
                break;
            } else if (pos === cp.offset) {
                if (Asyncify.state === Asyncify.State.Normal) {
                    Asyncify.handleSleep(function(wakeUp) { self._hc.pending = { wakeUp: wakeUp, cp: cp }; });
                    return 0;                          // unwinding; value ignored
                }
                if (Asyncify.state === Asyncify.State.Rewinding) {
                    Asyncify.handleSleep(function() {}); // completes the rewind
                    armed.splice(armIndex, 1);            // this checkpoint is done
                    continue;                           // also bound this read by the next one
                }
            } else if (pos > cp.offset) {
                armed.splice(armIndex, 1);                // already past it; cannot stop there
                continue;
            }
            break;
        }
        var count = origRead.call(FS, stream, buffer, offset, length, position);
        if (self._hc.trackingInputs && self._hc.readExtents && count > 0) {
            var path = FS.getPath(stream.node);
            self._hc.readExtents[path] = Math.max(self._hc.readExtents[path] || 0, pos + count);
        }
        return count;
    };
}

// Sparse memory image: immutable nonzero 4 KiB blocks share exact bytes with
// retained snapshots at the same offset. A grown heap is mostly untouched.
function hcMemoryScanner(idle) {
    var length = wasmMemory.buffer.byteLength;
    var next = self.wasmtexCheckpointScan && length <= 0x7fffffff && length % 4096 === 0
        ? self.wasmtexCheckpointScan(wasmMemory) : null;
    if (!next || !idle || !idle.length) return next;
    return function(at, end) {
        for (var i = 0; i < idle.length && at < end; i++) {
            var from = idle[i][0], to = idle[i][1];
            if (at >= to) continue;
            if (at < from) {
                var found = next(at, Math.min(from, end));
                if (found < from) return Math.min(found, end);
            }
            at = to;
        }
        return at < end ? next(at, end) : end;
    };
}

// Page-aligned [from, to) ranges TeX has allocated but not used, in address
// order; the last starts at the allocator's break and has no end. Reading one
// would commit its pages on systems without a shared zero page (macOS,
// Windows), so scans skip them. They describe the heap as it is now: read them
// before overwriting it. Engines without the export report none.
function hcIdleRanges() {
    if (typeof _wasmtexIdleRanges !== "function") return [];
    var at = _wasmtexIdleRanges() >>> 2;
    var words = new Uint32Array(wasmMemory.buffer);
    var count = words[at], ranges = [];
    for (var i = 0; i < count; i++) {
        var from = Math.ceil(words[at + 1 + 2 * i] / 4096) * 4096;
        var to = Math.floor(words[at + 2 + 2 * i] / 4096) * 4096;
        if (from < to) ranges.push([from, to]);
    }
    ranges.sort(function(a, b) { return a[0] - b[0]; });
    ranges.push([Math.ceil(words[at + 1 + 2 * count] / 4096) * 4096, Infinity]);
    return ranges;
}

// Avoid dirtying untouched capacity merely to restore bytes that are already zero.
function hcClearMemory(dst, from, end, next) {
    if (!next) { dst.fill(0, from, end); return; }
    var at = Math.ceil(from / 4096) * 4096;
    if (at > from) dst.fill(0, from, at);
    for (; at < end; at += 4096) {
        at = next(at, end);
        if (at === end) break;
        dst.fill(0, at, at + 4096);
    }
}

function hcSparseImage() {
    var held = Object.values(self._hc.checkpoints);
    var last = self._hc.checkpoints[self._hc.lastCheckpointId];
    if (last) held = [last].concat(held.filter(function(cp) { return cp !== last; }));
    var cursors = new Uint32Array(held.length);
    var src = new Uint8Array(wasmMemory.buffer), kept = [], bytes = 0;
    // WebAssembly memory grows in 64 KiB units: every 4 KiB page has
    // exactly 128 batches of eight words. One view covers the whole scan.
    var words = new Int32Array(src.buffer), next = hcMemoryScanner(hcIdleRanges());
    for (var at = 0; at < src.length; at += 4096) {
        if (next) {
            at = next(at, src.length);
            if (at === src.length) break;
        }
        var end = at + 4096, base = at >>> 2;
        var nonzero = !!next;
        // OR is zero exactly when every 32-bit word is zero.
        var j = base;
        for (; !nonzero && j < base + 1024; j += 8) {
            if (words[j] | words[j+1] | words[j+2] | words[j+3] |
                words[j+4] | words[j+5] | words[j+6] | words[j+7]) { nonzero = true; break; }
        }
        if (!nonzero) continue;
        var data = null, missed = null;
        // Pages and scan offsets increase. Leave later images untouched on a hit.
        for (var c = 0; c < held.length; c++) {
            var pages = held[c].image.pages, pos = cursors[c];
            while (pos < pages.length && pages[pos].at < at) pos++;
            cursors[c] = pos;
            if (pos === pages.length || pages[pos].at !== at) continue;
            var value = pages[pos].data;
            if (value === missed || value.length !== 4096) continue;
            missed = value;
            var prior = new Int32Array(value.buffer, value.byteOffset, 1024);
            var equal = true;
            // XOR followed by OR preserves exact equality, including all NaN and
            // signed-zero bit patterns. No floating-point comparison is used.
            var k = 0;
            for (; k < 1024; k += 8) {
                if ((prior[k] ^ words[base+k]) | (prior[k+1] ^ words[base+k+1]) |
                    (prior[k+2] ^ words[base+k+2]) | (prior[k+3] ^ words[base+k+3]) |
                    (prior[k+4] ^ words[base+k+4]) | (prior[k+5] ^ words[base+k+5]) |
                    (prior[k+6] ^ words[base+k+6]) | (prior[k+7] ^ words[base+k+7])) { equal = false; break; }
            }
            if (equal) { data = value; break; }
        }
        kept.push({at:at,data:data || src.slice(at,end)});
        bytes += end-at;
    }
    return {length:src.length,pages:kept,bytes:bytes};
}
function hcSnapshotFS() {
    var files = {};
    var prior = self._hc.checkpoints[self._hc.lastCheckpointId];
    var previousFiles = prior ? prior.fs.files : {};
    (function walk(dir) {
        var names = FS.readdir(dir);
        for (var i = 0; i < names.length; i++) {
            var n = names[i];
            if (n === "." || n === "..") continue;
            var p = dir + "/" + n;
            var st = FS.stat(p);
            if (FS.isDir(st.mode)) { walk(p); continue; }
            if (/\.fmt$/.test(n)) continue;   // read before any checkpoint; multi-MB
            var node = FS.lookupPath(p).node;
            var previous = previousFiles[p];
            var same = !!previous && previous.length === node.usedBytes;
            if (same) {
                for (var k = 0; k < node.usedBytes; k++) {
                    if (previous[k] !== node.contents[k]) { same = false; break; }
                }
            }
            files[p] = same ? previous : node.contents ? node.contents.slice(0, node.usedBytes) : new Uint8Array(0);
        }
    })(WORKROOT);
    var streams = [];
    for (var fd = 3; fd < FS.streams.length; fd++) {
        var s = FS.streams[fd];
        if (!s) continue;
        // A stream keeps the path it was opened with, but web2c renames the open
        // recorder to <job>.fls; reopening the old name would write a stray file.
        streams.push({ fd: fd, path: s.node ? FS.getPath(s.node) : s.path, flags: s.flags, position: s.position });
    }
    return { files: files, streams: streams };
}

function hcRestoreFS(snap) {
    closeFSStreams();
    cleanDir(WORKROOT);
    var p;
    for (p in snap.files) {
        var dir = p.substring(0, p.lastIndexOf("/"));
        try { FS.mkdirTree(dir); } catch(e) {}
        FS.writeFile(p, snap.files[p]);
    }
    // Active outputs belong to the suspended engine. A project may also contain
    // an older PDF with the job's name; replaying it would corrupt the prefix
    // whose offsets and buffered writes the restored heap still references.
    var outputs = new Set(snap.streams.filter(function(st) { return (st.flags & 3) !== 0; })
        .map(function(st) { return st.path; }));
    // Other project files retain the host's latest input bytes.
    for (p in self._hc.hostWrites) {
        var full = WORKROOT + "/" + p;
        if (outputs.has(full)) continue;
        var d2 = full.substring(0, full.lastIndexOf("/"));
        try { FS.mkdirTree(d2); } catch(e) {}
        FS.writeFile(full, self._hc.hostWrites[p]);
    }
    var placeholders = [];
    for (var i = 0; i < snap.streams.length; i++) {
        var st = snap.streams[i];
        var stream = FS.open(st.path, st.flags);
        while (stream.fd < st.fd) {          // keep fd numbering identical to the C side
            placeholders.push(stream);
            stream = FS.open(st.path, st.flags);
        }
        if (stream.fd !== st.fd) throw new Error("heap checkpoint: fd " + stream.fd + " != " + st.fd);
        stream.position = st.position;
    }
    for (var k = 0; k < placeholders.length; k++) { try { FS.close(placeholders[k]); } catch(e) {} }
}

// A secondary source can be resumed only before bytes any earlier read consumed.
// Resolve preamble aliases through MEMFS too: recorder spelling is not identity.
function hcPrefixSafe(cp) {
    if (!self._hc.readExtents || (self._hc.readExtents[WORKROOT + "/" + cp.path] || 0) > cp.offset) return false;
    if (!self._hc.transform || !self._hc.transform.usedPreamble) return true;
    if (!self._preambleInputFiles) return false;
    return !self._preambleInputFiles.some(function(path) {
        if (path === WORKROOT + "/" + cp.path) return true;
        try { return FS.lookupPath(path).node === cp.node; } catch(e) { return true; }
    });
}

function hcTakeSnapshot(cp) {
    var t0 = performance.now();
    var image = hcSparseImage();
    // The native recorder's stdio buffer may not have reached MEMFS yet. Reads
    // intercepted at the filesystem boundary prove the actual consumed prefix.
    var inputs = self._hc.readInputs ? Object.keys(self._hc.readInputs) : null;
    if (self._hc.transform && self._hc.transform.usedPreamble) {
        inputs = mergeRecorderInputs(self._preambleInputFiles, inputs);
    }
    var snap = {
        id: cp.id, line: cp.line, offset: cp.offset, path: cp.path,
        readExtents: Object.assign({}, self._hc.readExtents),
        prefixSafe: hcPrefixSafe(cp),
        image: image, currData: Asyncify.currData, sp: stackSave(),
        fs: hcSnapshotFS(), memlog: self.memlog,
        transform: self._hc.transform, inputs: inputs, inputsComplete: inputs !== null,
        bytes: image.bytes, ms: 0
    };
    snap.ms = performance.now() - t0;
    return snap;
}

function hcRestoreMemory(snap) {
    var idle = hcIdleRanges();
    var need = snap.image.length, have = wasmMemory.buffer.byteLength;
    if (need > have) {
        wasmMemory.grow(Math.ceil((need - have) / HC_PAGE));
        updateMemoryViews();
    }
    var dst = new Uint8Array(wasmMemory.buffer);
    // Cap fragmented SIMD scans by clearing the remaining suffix once.
    var next = hcMemoryScanner(idle), cursor = 0, gaps = 256;
    if (!next) dst.fill(0);
    for (var i = 0; i < snap.image.pages.length; i++) {
        var pg = snap.image.pages[i];
        if (next && cursor < pg.at) {
            hcClearMemory(dst, cursor, --gaps ? pg.at : dst.length, next);
            if (!gaps) next = null;
        }
        dst.set(pg.data, pg.at);
        cursor = pg.at + pg.data.length;
    }
    if (next && cursor < dst.length) hcClearMemory(dst, cursor, dst.length, next);
    stackRestore(snap.sp);
}

// The TeX main pass; on the Asyncify engine an armed checkpoint suspends it, we
// snapshot, then let it continue. Resolves with the exit status once TeX finished.
async function runTexMain(args) {
    if (!hcSupported() || !self._hc.armed.length) return runMain("pdflatex", args);
    return runMainAsync("pdflatex", args);
}

async function runMainAsync(programName, args) {
    var savedProgram = thisProgram;
    thisProgram = "./" + programName;
    var fullArgs = [programName].concat(args);
    var argPtrs = fullArgs.map(allocateString);
    argPtrs.push(0);
    var argv = _malloc(argPtrs.length * 4);
    var dv = new DataView(wasmMemory.buffer);
    for (var i = 0; i < argPtrs.length; i++) dv.setUint32(argv + i * 4, argPtrs[i], true);
    var status;
    self._hc.trackingInputs = true;
    try {
        try {
            status = _main(fullArgs.length, argv);
        } catch(e) {
            if (e instanceof ExitStatus) status = e.status; else throw e;
        }
        status = await hcContinueWhileSuspended(status);
    } finally {
        self._hc.trackingInputs = false;
        _free(argv);
        thisProgram = savedProgram;
    }
    return status;
}

// After main() returned: if a checkpoint suspended it, snapshot and resume; repeat
// for every armed checkpoint the run reaches.
async function hcContinueWhileSuspended(status) {
    var done = null;
    while (Asyncify.currData && self._hc.pending) {
        var pending = self._hc.pending;
        self._hc.pending = null;
        var snap = hcTakeSnapshot(pending.cp);
        snap.used = ++self._hc.tick;
        self._hc.checkpoints[snap.id] = snap;
        self._hc.lastCheckpointId = snap.id;
        hcEnforceBudget();
        self._hc.taken.push({ id: snap.id, line: snap.line, path: snap.path === self.mainfile ? undefined : snap.path, prefixSafe: snap.prefixSafe, bytes: snap.bytes, ms: Math.round(snap.ms), inputs: snap.inputs, inputsComplete: snap.inputsComplete });
        if (!done) done = Asyncify.whenDone();
        try {
            pending.wakeUp(0);
            // wakeUp runs synchronously until the next suspension or completion.
            // Waiting for completion at every checkpoint deadlocks the second one.
            if (!self._hc.pending) status = await done;
        } catch(e) {
            if (e instanceof ExitStatus) status = e.status; else throw e;
        }
    }
    return status;
}

// Rewrite the host's main file the way the checkpointed run saw it (preamble padding
// and the semantic-trace injection keep line numbers, so offsets carry over).
function hcTransformMain(text, transform) {
    var out = text;
    if (transform && transform.usedPreamble) {
        var split = extractPreamble(out);
        if (split) {
            var padding = "";
            for (var i = 1; i < transform.preambleLineCount; i++) padding += "%\n";
            out = padding + split.body;
        }
    }
    var bdTag = "\\begin{document}";
    var bdIdx = out.indexOf(bdTag);
    if (bdIdx >= 0) {
        var afterBD = bdIdx + bdTag.length;
        out = out.slice(0, afterBD) + "\\input{__strace}" + out.slice(afterBD);
    }
    return out;
}

// compileheapcheckpoint {id, checkpoints?}: resume the run from a checkpoint on the
// project files as the host last wrote them, and finish like a normal compile.
async function compileFromHeapCheckpointRoutine(data) {
    var routineStart = performance.now();
    var snap = self._hc.checkpoints[data["id"]];
    var phaseTimings = self._activePhaseTimings = {
        formatInstallMs: 0, heapSizeBytes: wasmMemory.buffer.byteLength, heapRestoreMs: 0,
        heapSnapshotBytes: snap ? snap.bytes : 0, heapSnapshotMs: 0, preambleBuildMs: 0,
        preambleExportMs: 0, postProcessMs: 0, texRunMs: 0, workerTotalMs: 0, checkpointResume: true
    };
    if (!snap || !hcSupported()) {
        self.postMessage({ "result": "failed", "status": -1, "log": "no such heap checkpoint", "cmd": "compile" });
        return;
    }
    snap.used = ++self._hc.tick;
    var restoreStart = performance.now();
    hcRestoreFS(snap.fs);
    var hostMain = self._hc.hostWrites[self.mainfile];
    if (typeof hostMain !== "string") {
        try { hostMain = FS.readFile(WORKROOT + "/" + self.mainfile, { encoding: "utf8" }); } catch(e) { hostMain = ""; }
    }
    FS.writeFile(WORKROOT + "/" + self.mainfile, hcTransformMain(hostMain, snap.transform));
    hcRestoreMemory(snap);
    if (typeof _setPreviewPageLimit === "function") _setPreviewPageLimit(self._previewPageLimit || 0);
    self.memlog = snap.memlog;
    phaseTimings.heapRestoreMs = performance.now() - restoreStart;
    hcArm(data["checkpoints"], snap.transform);
    (snap.inputs || []).forEach(function(path) { self._hc.readInputs[path] = true; });
    // Arms at or before the resume point can never be reached again.
    var resumePath = snap.path || self.mainfile;
    self._hc.readExtents = Object.assign({}, snap.readExtents);
    self._hc.armed = self._hc.armed.filter(function(cp) { return cp.path !== resumePath || cp.offset > snap.offset; });
    self._hc.resuming = { node: FS.lookupPath(WORKROOT + "/" + resumePath).node };
    var texStart = performance.now();
    var status;
    self._hc.trackingInputs = true;
    try {
        Asyncify.state = Asyncify.State.Rewinding;
        Asyncify.currData = snap.currData;
        _asyncify_start_rewind(snap.currData);
        try {
            status = _main();
        } catch(e) {
            if (e instanceof ExitStatus) status = e.status; else throw e;
        }
        status = await hcContinueWhileSuspended(status);
    } catch(e) {
        console.error("[heap-checkpoint] resume crashed: " + e);
        status = -254;
    } finally {
        self._hc.trackingInputs = false;
    }
    hcDisarm();
    phaseTimings.texRunMs = performance.now() - texStart;
    FS.writeFile(WORKROOT + "/" + self.mainfile, hostMain);
    finishCompile({ routineStart: routineStart, phaseTimings: phaseTimings, usedPreamble: !!(snap.transform && snap.transform.usedPreamble), preambleRebuilt: false }, status);
}

// The engine binary: the plain build, or the Asyncify build that supports heap
// checkpoints (#81) when the host loaded this worker with `?engine=checkpoint`.
(function() {
    var wantCheckpoint = false;
    try {
        wantCheckpoint = new URLSearchParams(self.location.search).get("engine") === "checkpoint";
    } catch(e) {}
    if (wantCheckpoint) {
        // A self-hosted asset set may predate the checkpoint build; fall back to the
        // plain engine rather than failing to boot (the host then sees no checkpoint
        // support and keeps the page-break path).
        try {
            importScripts("wasmtex-pdftex-checkpoint.js");
            return;
        } catch(e) {
            console.warn("[wasmtex] checkpoint engine unavailable, loading the plain build: " + e);
        }
    }
    importScripts("wasmtex-pdftex.js");
})();
