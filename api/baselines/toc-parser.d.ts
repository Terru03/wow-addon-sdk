import { WoWClient, WoWGameMode, type TocParseResult } from '@wow-addon/addon-metadata';
/**
 * @public
 */
export interface TocParseOptions {
    /** Explicit environment selection; never inferred from a Hardcore/SoD TOC suffix. */
    readonly client?: WoWClient;
    readonly gameMode?: WoWGameMode;
}
/**
 * Parses one TOC file. The client and client family come from `options.client`, or else from a client
 * suffix in the file name after an underscore or a hyphen, such as `Name_Vanilla.toc` or `Name-Vanilla.toc`.
 * A file stem matching its parent folder ignoring case is the full AddOn name and has no suffix.
 * The suffix is matched without regard to case. `metadata.name` is the file name without the suffix.
 *
 * @public
 */
export declare function parseToc(content: string, tocPath: string, options?: TocParseOptions): TocParseResult;
