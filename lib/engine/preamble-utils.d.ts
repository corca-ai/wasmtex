export interface PreambleSplit {
    /** Everything before \begin{document} */
    preamble: string;
    /** Everything from \begin{document} onwards (inclusive) */
    body: string;
    /** Number of lines in the preamble portion */
    preambleLineCount: number;
}
/** Locate the first active document marker without allocating a line array. */
export declare function documentStart(source: string): number;
/** Split TeX source into preamble and body at the first document marker. */
export declare function extractPreamble(texSource: string): PreambleSplit | null;
/**
 * Simple string hash (djb2 variant). Returns a base-36 string.
 * Used to detect preamble changes without comparing full text.
 */
export declare function simpleHash(str: string): string;
