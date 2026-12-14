/** Checks file references on disk. This is the only SDK package with file system access. */
import { open, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { Diagnostic, SourceReference } from '@wow-addon/diagnostics';

/**
 * One path to check. Expand variables such as `[Family]` before the call.
 *
 * @beta
 */
export interface FileReference {
  /** The path as written in the TOC or XML file. Both `\` and `/` separate folders. */
  readonly path: string;
  /**
   * Folders below the root to try, in order. Use `''` for the root itself and the actual upper/lower case.
   * The next folder is tried only when the file is missing.
   */
  readonly directories: readonly string[];
  /** The position to show in diagnostics. */
  readonly source: SourceReference;
}

/**
 * Why a path was not checked.
 *
 * @beta
 */
export type FileReferenceRejection = 'outside-root' | 'invalid-path' | 'variable' | 'link' | 'wrong-type' | 'ambiguous';

/**
 * `file` is the actual path below the root, with `/` between folders.
 *
 * @beta
 */
export type FileReferenceResult =
  | { readonly status: 'found' | 'case-mismatch'; readonly file: string }
  | { readonly status: 'missing' | 'unreadable' }
  | { readonly status: 'rejected'; readonly reason: FileReferenceRejection };

/**
 * `results` has one item for each reference, in the same order.
 *
 * @beta
 */
export interface FileReferenceReport {
  readonly results: readonly FileReferenceResult[];
  readonly diagnostics: readonly Diagnostic[];
}

type Listing = { readonly name: string; readonly kind: 'file' | 'directory' | 'link' | 'other' }[];

const SEPARATORS = /[\\/]+/;
/** Windows reserves these names for devices, also with an extension. */
const DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i;
const MISSING: FileReferenceResult = { status: 'missing' };
const UNREADABLE: FileReferenceResult = { status: 'unreadable' };
/**
 * Windows compares names one character at a time without regard to case, also outside A-Z (`ä` and `Ä`).
 * A character whose upper case is longer, such as `ß`, stays as it is, as on Windows.
 */
const foldCase = (name: string): string => Array.from(name, character => {
  const upper = character.toUpperCase();
  return upper.length === character.length ? upper : character;
}).join('');
const rejected = (reason: FileReferenceRejection): FileReferenceResult => ({ status: 'rejected', reason });

/** A file that disappears during the check is missing. Every other failure means that it could not be read. */
function failure(error: unknown): FileReferenceResult {
  const code = (error as { code?: unknown } | null)?.code;
  return { ...(code === 'ENOENT' || code === 'ENOTDIR' ? MISSING : UNREADABLE) };
}

function pathProblem(value: string): FileReferenceRejection | undefined {
  if (/^$|^[\\/]|[\\/]$|[\0-\x1f<>:"|?*]/.test(value)) return 'invalid-path';
  if (/\[[^\]\\/]*\]/.test(value)) return 'variable';
  // Windows ignores a dot or space at the end of a name, so such a name is never exact.
  return value.split(SEPARATORS).some(name => name !== '.' && name !== '..' && (/[ .]$/.test(name) || DEVICE.test(name)))
    ? 'invalid-path' : undefined;
}

/** Combines both paths without file access. Undefined means that the path leaves the root. */
function namesBelowRoot(directory: string, value: string): string[] | undefined {
  const names: string[] = [];
  for (const name of [...directory.split(SEPARATORS), ...value.split(SEPARATORS)]) {
    if (name === '' || name === '.') continue;
    if (name !== '..') names.push(name);
    else if (names.pop() === undefined) return undefined;
  }
  return names;
}

function copyReference(reference: FileReference): FileReference {
  const { path: value, directories, source } = reference;
  if (typeof value !== 'string') throw new TypeError('A file reference needs a path.');
  if (!Array.isArray(directories) || directories.length === 0 ||
      !directories.every(directory => typeof directory === 'string' && !/^[\\/]|^[A-Za-z]:/.test(directory))) {
    throw new TypeError('A file reference needs at least one folder below the root.');
  }
  const { start, end } = source.range;
  return {
    path: value, directories: [...directories],
    source: { file: source.file, range: { start: { line: start.line, column: start.column }, end: { line: end.line, column: end.column } } },
  };
}

function describe({ path: value, source }: FileReference, result: FileReferenceResult): Diagnostic | undefined {
  switch (result.status) {
    case 'found': return undefined;
    case 'missing': return { code: 'FILE0001', severity: 'error', message: `File not found: ${value}`, source };
    case 'unreadable': return { code: 'FILE0002', severity: 'error', message: `File cannot be read: ${value}`, source };
    case 'case-mismatch': return {
      code: 'FILE0003', severity: 'warning', message: `Upper/lower case differs: ${value} is named ${result.file}`, source,
    };
    case 'rejected': return { code: 'FILE0004', severity: 'warning', message: `File not checked (${result.reason}): ${value}`, source };
  }
}

/**
 * Checks whether each referenced file exists below `root`, can be opened and is written with the same upper/lower case.
 * It does not read file content, follow references inside files or evaluate conditions.
 * The promise is rejected when `root` is not an accessible folder or an argument has the wrong shape.
 *
 * @beta
 */
export async function checkFileReferences(root: string, references: readonly FileReference[]): Promise<FileReferenceReport> {
  if (typeof root !== 'string' || root === '') throw new TypeError('A root folder is required.');
  const checked = references.map(copyReference);
  // The root itself may be a link. Links below it are not followed.
  const base = await realpath(root);
  const listings = new Map<string, Promise<Listing>>();
  const opened = new Map<string, Promise<FileReferenceResult | undefined>>();

  function list(directory: string): Promise<Listing> {
    let listing = listings.get(directory);
    if (!listing) {
      listing = readdir(path.join(base, directory), { withFileTypes: true }).then(entries => entries.map(entry => ({
        name: entry.name,
        kind: entry.isSymbolicLink() ? 'link' : entry.isFile() ? 'file' : entry.isDirectory() ? 'directory' : 'other',
      })));
      listings.set(directory, listing);
    }
    return listing;
  }
  /** Permissions are only reliable when the file is actually opened. */
  async function tryOpen(file: string): Promise<FileReferenceResult | undefined> {
    const full = path.join(base, file);
    let problem: FileReferenceResult | undefined;
    try { await (await open(full, 'r')).close(); } catch (error) { problem = failure(error); }
    // A folder or file can be replaced with a link after it was listed. Its real path is then a different one.
    try { return await realpath(full) === full ? problem : rejected('link'); } catch (error) { return problem ?? failure(error); }
  }
  function openProblem(file: string): Promise<FileReferenceResult | undefined> {
    let problem = opened.get(file);
    if (!problem) {
      problem = tryOpen(file);
      opened.set(file, problem);
    }
    return problem;
  }

  async function lookup(directory: string, value: string): Promise<FileReferenceResult> {
    const names = namesBelowRoot(directory, value);
    if (!names) return rejected('outside-root');
    if (names.length === 0) return rejected('wrong-type');
    // Only names from a directory listing are used to open anything.
    const actual: string[] = [];
    for (const [index, name] of names.entries()) {
      let listing: Listing;
      try { listing = await list(actual.join('/')); } catch (error) { return failure(error); }
      const matches = listing.filter(entry => foldCase(entry.name) === foldCase(name));
      const match = matches[0];
      if (!match) return { ...MISSING };
      if (matches.length > 1) return rejected('ambiguous');
      if (match.kind === 'link') return rejected('link');
      if (index < names.length - 1) {
        if (match.kind !== 'directory') return { ...MISSING };
      } else if (match.kind !== 'file') return rejected('wrong-type');
      actual.push(match.name);
    }
    const file = actual.join('/');
    const problem = await openProblem(file);
    return problem ? { ...problem } : { status: file === names.join('/') ? 'found' : 'case-mismatch', file };
  }

  async function check({ path: value, directories }: FileReference): Promise<FileReferenceResult> {
    const problem = pathProblem(value);
    if (problem) return rejected(problem);
    let missing: FileReferenceResult | undefined;
    for (const directory of directories) {
      const result = await lookup(directory, value);
      if (result.status === 'missing') { missing = result; continue; }
      // `..` can be valid from the XML folder and leave the root from the next folder. The file is then still missing.
      if (missing && result.status === 'rejected' && result.reason === 'outside-root') continue;
      return result;
    }
    return missing ?? rejected('outside-root');
  }

  await list('');
  const results: FileReferenceResult[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const reference of checked) {
    const result = await check(reference);
    const diagnostic = describe(reference, result);
    results.push(result);
    if (diagnostic) diagnostics.push(diagnostic);
  }
  return { results, diagnostics };
}
