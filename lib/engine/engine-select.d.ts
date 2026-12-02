export type TexEngine = 'pdflatex' | 'xelatex' | 'lualatex';
/** Engine choice plus an override sentinel meaning "decide from the source". */
export type EngineOption = TexEngine | 'auto';
export interface EngineDetection {
    engine: TexEngine;
    /** Human-readable explanation of why this engine was chosen. */
    reason: string;
    /** True when an explicit magic comment (not a heuristic) forced the engine. */
    forced: boolean;
}
/**
 * Detect the engine a document requires. Precedence:
 *  1. `% !TEX program` magic comment (forced).
 *  2. Lua intent (`\directlua` or a lua-only package) → lualatex.
 *  3. XeTeX-only CJK (`xeCJK`, `xetexko`) → xelatex.
 *  4. Any Unicode-engine package or fontspec command → xelatex.
 *  5. Otherwise → pdflatex.
 */
export declare function detectEngine(source: string): EngineDetection;
/**
 * Resolve the engine to use given an explicit option and the document source.
 * An explicit (non-`auto`) option always wins; `auto`/undefined detects.
 */
export declare function resolveEngine(source: string, option: EngineOption | undefined): EngineDetection;
