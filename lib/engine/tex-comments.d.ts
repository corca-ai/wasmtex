/** Strip TeX line comments while preserving line endings and escaped percents. */
export declare function stripTexComments(source: string): string;
export declare function activeCommands(source: string, pattern: RegExp, visit: (m: RegExpExecArray) => boolean): void;
