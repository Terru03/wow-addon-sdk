import { parseXml } from '@wow-addon/xml-parser';
import type { XmlElement, XmlName, XmlText, XmlValue, XmlParseResult } from '@wow-addon/xml-parser';
import type { Diagnostic, SourceRange, SourceReference } from '@wow-addon/diagnostics';
import type { ConditionDescriptor, GlobalDeclaration } from '@wow-addon/global-registry';

/** Exact expanded-name selector; null denotes no namespace. @public */
export interface XmlElementSelector {
  readonly namespaceUri: string | null;
  readonly localName: string;
}
/** Explicit, disjoint caller vocabulary; no game schema or default widget list. @public */
export interface XmlAnalysisPolicy {
  readonly roots: readonly XmlElementSelector[];
  readonly frameElements: readonly XmlElementSelector[];
  readonly includeElements: readonly XmlElementSelector[];
  readonly scriptElements: readonly XmlElementSelector[];
  readonly handlerContainers: readonly XmlElementSelector[];
  readonly handlerElements: readonly XmlElementSelector[];
}
/**
 * A named frame that a template creates in every frame that inherits it.
 * `name` is the text after a leading `$parent` when `parentRelative` is true,
 * and the whole name otherwise. It is null when the name cannot be resolved.
 * `parent` is the index of the nearest named child above this one, or null
 * for the inheriting frame itself. @public
 */
export interface XmlTemplateChild {
  readonly name: string | null;
  readonly parentRelative: boolean;
  readonly parent: number | null;
  readonly source: SourceReference;
}
/** A template (`virtual="true"`), with the children of the templates it inherits included. @public */
export interface XmlTemplate {
  readonly name: string;
  readonly children: readonly XmlTemplateChild[];
  readonly source: SourceReference;
}
/** Caller-owned inventory identity and inherited restrictions, copied per call. @public */
export interface XmlAnalysisOptions {
  readonly addonId: string;
  readonly policy: XmlAnalysisPolicy;
  readonly conditions?: readonly ConditionDescriptor[];
  /** Templates from files that were loaded earlier, in load order, such as an earlier result's `templates`. */
  readonly templates?: readonly XmlTemplate[];
}
/** Unresolved frame/template fact; an optional declaration always has unknown activation. @public */
export interface XmlFrameCandidate {
  readonly elementIndex: number;
  readonly name: XmlValue | null;
  readonly virtual: XmlValue | null;
  readonly inherits: XmlValue | null;
  readonly source: SourceReference;
  readonly declarationIndex: number | null;
}
/** An unresolved source-bearing target. No path resolution or file access occurs. @public */
export interface XmlFileReference {
  readonly elementIndex: number;
  readonly kind: 'include' | 'script';
  readonly target: XmlValue;
  readonly source: SourceReference;
}
/** Decoded direct-child body, with disjoint original maps; not a Lua parse verdict. @public */
export interface XmlInlineScript {
  readonly elementIndex: number;
  readonly kind: 'chunk' | 'handler';
  readonly body: XmlValue;
  readonly source: SourceReference;
}
/** Complete means extraction under caller policy, never runtime loading/reachability. @public */
export interface XmlAnalysisResult {
  readonly schemaVersion: 1;
  readonly complete: boolean;
  readonly frames: readonly XmlFrameCandidate[];
  readonly references: readonly XmlFileReference[];
  readonly scripts: readonly XmlInlineScript[];
  readonly declarations: readonly GlobalDeclaration[];
  readonly diagnostics: readonly Diagnostic[];
  /** The input templates followed by this file's templates. A later template replaces one with the same name. */
  readonly templates: readonly XmlTemplate[];
}

type RecordValue = Record<string, unknown>;
class Failure extends Error { constructor(readonly code: string) { super(code); } }
const record = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const roles = ['roots', 'frameElements', 'includeElements', 'scriptElements', 'handlerContainers', 'handlerElements'] as const;
const key = (uri: string | null, local: string) => JSON.stringify([uri, local]);
function own(value: unknown, name: string): unknown {
  if (!record(value) || !Object.hasOwn(value, name)) throw new Failure('XUI0001');
  return value[name];
}
function dense(value: unknown, maximum: number, code: string): asserts value is unknown[] {
  if (!Array.isArray(value)) throw new Failure('XUI0001');
  if (value.length > maximum) throw new Failure(code);
  for (let i = 0; i < value.length; i++) if (!Object.hasOwn(value, i)) throw new Failure('XUI0001');
}
function optionArray(value: unknown, maximum: number, reserve?: (length: number) => void): unknown[] {
  if (!Array.isArray(value)) throw new Failure('XUI0001');
  const length = value.length;
  if (!Number.isSafeInteger(length) || length < 0) throw new Failure('XUI0001');
  if (length > maximum) throw new Failure('XUI0003');
  reserve?.(length);
  const snapshot: unknown[] = [];
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(value, i)) throw new Failure('XUI0001');
    snapshot.push(value[i]);
  }
  return snapshot;
}
function sourceSnapshot(value: unknown, consume: (value: unknown) => string): SourceReference {
  const file = consume(own(value, 'file'));
  if (!file) throw new Failure('XUI0001');
  const range = own(value, 'range');
  function point(value: unknown) {
    const line = own(value, 'line'), column = own(value, 'column');
    if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column) || (line as number) < 0 || (column as number) < 0) {
      throw new Failure('XUI0001');
    }
    return { line: line as number, column: column as number };
  }
  const start = point(own(range, 'start')), end = point(own(range, 'end'));
  if (end.line < start.line || (end.line === start.line && end.column < start.column)) throw new Failure('XUI0001');
  return { file, range: { start, end } };
}
function copySource(source: SourceReference): SourceReference {
  return { file: source.file, range: {
    start: { line: source.range.start.line, column: source.range.start.column },
    end: { line: source.range.end.line, column: source.range.end.column },
  } };
}

/**
 * Extract bounded XML facts under an explicit caller policy, without executing
 * source, fetching references or inferring a game schema. Namespace-aware XML
 * syntax budgets remain unchanged. All declarations have unknown activation.
 * Native option getters are caller code; only documented own fields are read.
 * Options: 1 Mi UTF-16 string units, 50,000 selector/condition/value entries,
 * 128 selectors per role, 256 conditions and 1,024 values per condition.
 * Output: 50,000 fact/declaration/condition/value-cell/mapping records total.
 * Input/backend/resource failures expose no partial facts; XUI0004 warnings
 * preserve independent facts with complete=false. They include handlers that
 * are skipped because the policy does not list their name or owner. An XML0006
 * warning from the XML parser is passed on and does not change completeness.
 * Returned nested records are independently owned, not runtime frozen. Inline
 * bodies are not parsed as Lua.
 * A name that starts with `$parent`, and the named children of inherited
 * templates, give declarations by the rules observed on Classic Era 1.15.9
 * (see docs/PARENT-NAMES-CLIENT-PROBE.md). Only templates defined earlier in
 * the file or given in `templates` are used. Names that depend on untested
 * rules or unknown templates get no declaration. Templates passed on from
 * the input count toward the output limit. A failed result returns no
 * templates, so callers keep their previous list. A file whose root is not
 * in `policy.roots` passes the input templates on unchanged.
 * Callers own process/heap/deadline supervision; this API is not a JS sandbox.
 * @public
 */
export function analyzeXml(content: string, sourcePath: string, options: XmlAnalysisOptions): XmlAnalysisResult {
  const file = typeof sourcePath === 'string' ? sourcePath : '';
  const anchor: SourceReference = { file, range: { start: { line: 0, column: 0 }, end: { line: 0, column: 0 } } };
  const empty = (diagnostics: Diagnostic[]): XmlAnalysisResult =>
    ({ schemaVersion: 1, complete: false, frames: [], references: [], scripts: [], declarations: [], diagnostics, templates: [] });
  const messages: Record<string, string> = {
    XUI0001: 'Invalid XML analysis input projection.',
    XUI0002: 'XML syntax backend projection is unavailable.',
    XUI0003: 'XML analysis resource limit exceeded.',
    XUI0004: 'Unsupported or ambiguous XML construct under the caller policy.',
  };
  const failed = (code: string) => empty([{ code, severity: 'error', message: messages[code]!, source: copySource(anchor) }]);
  let addonId: string, conditions: ConditionDescriptor[], policy: Record<typeof roles[number], Set<string>>;
  let inputTemplates: XmlTemplate[];
  try {
    if (typeof content !== 'string' || !file || !record(options)) throw new Failure('XUI0001');
    let units = 0, entries = 0;
    function consume(value: unknown) {
      if (typeof value !== 'string') throw new Failure('XUI0001');
      units += value.length;
      if (units > 1024 * 1024) throw new Failure('XUI0003');
      return value;
    }
    function entry(length: number) { if (entries + length > 50000) throw new Failure('XUI0003'); entries += length; }
    addonId = consume(own(options, 'addonId'));
    if (!addonId) throw new Failure('XUI0001');
    const selectedPolicy = own(options, 'policy'), all = new Set<string>();
    policy = { roots: new Set(), frameElements: new Set(), includeElements: new Set(), scriptElements: new Set(),
      handlerContainers: new Set(), handlerElements: new Set() };
    for (const role of roles) {
      const selectors = optionArray(own(selectedPolicy, role), 128, entry);
      if (role === 'roots' && !selectors.length) throw new Failure('XUI0001');
      for (const selector of selectors) {
        const uriValue = own(selector, 'namespaceUri');
        const uri = uriValue === null ? null : consume(uriValue);
        const local = consume(own(selector, 'localName'));
        if (!local || local.includes(':') || uri === '') throw new Failure('XUI0001');
        const selected = key(uri, local);
        if (all.has(selected)) throw new Failure('XUI0001');
        all.add(selected); policy[role].add(selected);
      }
    }
    conditions = [];
    if (Object.hasOwn(options, 'conditions')) {
      const selected = optionArray(options.conditions, 256, entry);
      for (const condition of selected) {
        const providerId = consume(own(condition, 'providerId')), name = consume(own(condition, 'name'));
        const raw = consume(own(condition, 'raw'));
        if (!providerId || !name) throw new Failure('XUI0001');
        const selectedValues = optionArray(own(condition, 'values'), 1024, entry);
        const values: string[] = [];
        for (const value of selectedValues) values.push(consume(value));
        const source = sourceSnapshot(own(condition, 'source'), consume);
        conditions.push({ providerId, name, raw, values, source });
      }
    }
    inputTemplates = [];
    if (Object.hasOwn(options, 'templates')) {
      for (const template of optionArray(options.templates, 50000, entry)) {
        const name = consume(own(template, 'name'));
        if (!name) throw new Failure('XUI0001');
        const children: XmlTemplateChild[] = [];
        for (const [index, child] of optionArray(own(template, 'children'), 50000, entry).entries()) {
          const nameValue = own(child, 'name'), parentRelative = own(child, 'parentRelative'), parent = own(child, 'parent');
          const childName = nameValue === null ? null : consume(nameValue);
          if (typeof parentRelative !== 'boolean' ||
              !(parent === null || (Number.isSafeInteger(parent) && (parent as number) >= 0 && (parent as number) < index))) throw new Failure('XUI0001');
          children.push({ name: childName, parentRelative, parent: parent as number | null, source: sourceSnapshot(own(child, 'source'), consume) });
        }
        inputTemplates.push({ name, children, source: sourceSnapshot(own(template, 'source'), consume) });
      }
    }
  } catch (error) { return failed(error instanceof Failure ? error.code : 'XUI0001'); }

  // Oversized XML stays an XML syntax/profile failure and is checked before indexing.
  if (content.length > 1024 * 1024) {
    return empty([{ code: 'XML0003', severity: 'error', message: 'XML parse resource limit exceeded.', source: copySource(anchor) }]);
  }
  const starts = [0], ends: number[] = [];
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\r' || content[i] === '\n') {
      ends.push(i);
      if (content[i] === '\r' && content[i + 1] === '\n') i++;
      starts.push(i + 1);
    }
  }
  ends.push(content.length);
  function bounds(value: unknown): [number, number] {
    const source = sourceSnapshot(value, value => { if (typeof value !== 'string') throw new Failure('XUI0002'); return value; });
    if (source.file !== file) throw new Failure('XUI0002');
    function offset(point: { line: number; column: number }) {
      const start = starts[point.line], end = ends[point.line];
      if (start === undefined || end === undefined || point.column > end - start) throw new Failure('XUI0002');
      return start + point.column;
    }
    return [offset(source.range.start), offset(source.range.end)];
  }
  function inside(inner: [number, number], outer: [number, number]) {
    if (inner[0] < outer[0] || inner[1] > outer[1]) throw new Failure('XUI0002');
  }
  let syntax: XmlParseResult;
  const syntaxWarnings: Diagnostic[] = [];
  try {
    syntax = parseXml(content, file);
    // Validate the consumed syntax seam before projecting anything from it.
    if (own(syntax, 'schemaVersion') !== 1 || typeof own(syntax, 'complete') !== 'boolean') throw new Failure('XUI0002');
    dense(own(syntax, 'elements'), 50000, 'XUI0002');
    dense(own(syntax, 'text'), 50000, 'XUI0002');
    dense(own(syntax, 'diagnostics'), 50000, 'XUI0002');
    const xmlMessages: Record<string, string> = {
      XML0001: 'Invalid XML parse input projection.', XML0002: 'Invalid XML syntax or namespace constraints.',
      XML0003: 'XML parse resource limit exceeded.', XML0004: 'XML declaration or DTD is forbidden by the XML profile.',
      XML0005: 'XML backend projection is unavailable.',
      XML0006: 'The undeclared xsi prefix of the root schemaLocation attribute was accepted.',
    };
    const diagnostics: Diagnostic[] = [];
    for (const d of syntax.diagnostics) {
      const code = own(d, 'code');
      const severity = code === 'XML0006' ? 'warning' : 'error';
      if (typeof code !== 'string' || !Object.hasOwn(xmlMessages, code) || own(d, 'severity') !== severity ||
          own(d, 'message') !== xmlMessages[code]) throw new Failure('XUI0002');
      const range = bounds(own(d, 'source'));
      if (severity === 'warning' && (syntaxWarnings.length || content.slice(...range) !== 'xsi:schemaLocation')) throw new Failure('XUI0002');
      (severity === 'warning' ? syntaxWarnings : diagnostics).push(
        { code, severity, message: xmlMessages[code]!, source: copySource(d.source) });
    }
    if (!syntax.complete) {
      if (syntax.elements.length || syntax.text.length || !diagnostics.length || syntaxWarnings.length) throw new Failure('XUI0002');
      return empty(diagnostics);
    }
    if (diagnostics.length || !syntax.elements.length) throw new Failure('XUI0002');
    let records = 0;
    const count = () => { if (++records > 50000) throw new Failure('XUI0002'); };
    function validateName(name: XmlName, source: SourceReference) {
      const qualified = own(name, 'qualifiedName'), local = own(name, 'localName');
      const prefix = own(name, 'prefix'), uri = own(name, 'namespaceUri');
      if (!nonempty(qualified) || !nonempty(local) || !(prefix === null || nonempty(prefix)) ||
          !(uri === null || nonempty(uri)) || (prefix !== null && uri === null) ||
          qualified !== (prefix === null ? local : `${prefix}:${local}`)) throw new Failure('XUI0002');
      const [a, b] = bounds(source);
      if (content.slice(a, b) !== qualified) throw new Failure('XUI0002');
    }
    function validateValue(value: XmlValue, attribute: boolean, cdata = false) {
      const decoded = own(value, 'value');
      if (typeof decoded !== 'string') throw new Failure('XUI0002');
      const outer = bounds(own(value, 'source'));
      const mappings = own(value, 'mappings'); dense(mappings, 50000, 'XUI0002');
      let end = 0, rawEnd = outer[0];
      for (const mapping of value.mappings) {
        count();
        const a = own(mapping, 'decodedStart'), b = own(mapping, 'decodedEnd'), kind = own(mapping, 'kind');
        if (a !== end || !Number.isSafeInteger(b) || (b as number) <= end || (b as number) > decoded.length) throw new Failure('XUI0002');
        const raw = bounds(own(mapping, 'source')); inside(raw, outer);
        if (raw[0] !== rawEnd || raw[1] <= raw[0]) throw new Failure('XUI0002');
        const spelling = content.slice(...raw), part = decoded.slice(end, b as number);
        if (kind === 'literal') {
          if (part !== spelling) throw new Failure('XUI0002');
        } else if (kind === 'normalized') {
          const expected = /^(?:\r\n|\r)$/u.test(spelling) ? (attribute ? ' ' : '\n') :
            attribute && /^[\t\n]$/u.test(spelling) ? ' ' : null;
          if (part !== expected) throw new Failure('XUI0002');
        } else if (kind === 'entity' && !cdata) {
          const predefined: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&apos;': "'", '&quot;': '"' };
          const numeric = /^&#(?:x([0-9A-Fa-f]+)|([0-9]+));$/u.exec(spelling);
          const expected = Object.hasOwn(predefined, spelling) ? predefined[spelling] : numeric ?
            String.fromCodePoint(Number.parseInt(numeric[1] ?? numeric[2]!, numeric[1] === undefined ? 10 : 16)) : undefined;
          if (part !== expected) throw new Failure('XUI0002');
        } else throw new Failure('XUI0002');
        end = b as number; rawEnd = raw[1];
      }
      if (end !== decoded.length || rawEnd !== outer[1]) throw new Failure('XUI0002');
    }
    const intervals: { index: number; start: number; end: number; contentStart: number; contentEnd: number }[] = [];
    const ancestry: typeof intervals = [];
    let previous = -1;
    for (const [i, element] of syntax.elements.entries()) {
      count();
      const outer = bounds(own(element, 'source')), open = bounds(own(element, 'openSource'));
      inside(open, outer);
      if (outer[0] <= previous || open[0] !== outer[0]) throw new Failure('XUI0002');
      previous = outer[0];
      const parent = own(element, 'parentIndex');
      if (i === 0 ? parent !== null : !Number.isSafeInteger(parent) || (parent as number) < 0 || (parent as number) >= i) throw new Failure('XUI0002');
      while (ancestry.length && outer[0] >= ancestry[ancestry.length - 1]!.contentEnd) ancestry.pop();
      const enclosing = ancestry[ancestry.length - 1];
      if (parent !== (enclosing?.index ?? null)) throw new Failure('XUI0002');
      if (enclosing) inside(outer, [enclosing.contentStart, enclosing.contentEnd]);
      validateName(element.name, element.nameSource); inside(bounds(element.nameSource), open);
      const close = own(element, 'closeSource');
      if (close === null) {
        if (!content.slice(...open).endsWith('/>') || outer[1] !== open[1]) throw new Failure('XUI0002');
      } else {
        const closing = bounds(close); inside(closing, outer);
        if (closing[0] < open[1] || closing[1] !== outer[1]) throw new Failure('XUI0002');
      }
      const interval = { index: i, start: outer[0], end: outer[1], contentStart: open[1],
        contentEnd: close === null ? open[1] : bounds(close)[0] };
      intervals.push(interval); ancestry.push(interval);
      dense(own(element, 'attributes'), 50000, 'XUI0002');
      for (const attribute of element.attributes) {
        count(); inside(bounds(attribute.source), open);
        validateName(attribute.name, attribute.nameSource); inside(bounds(attribute.nameSource), bounds(attribute.source));
        validateValue(attribute.value, true); inside(bounds(attribute.value.source), bounds(attribute.source));
      }
    }
    previous = -1;
    for (const text of syntax.text) {
      count();
      if (!Number.isSafeInteger(text.parentIndex) || text.parentIndex < 0 || text.parentIndex >= syntax.elements.length ||
          (text.kind !== 'text' && text.kind !== 'cdata')) throw new Failure('XUI0002');
      validateValue(text.value, false, text.kind === 'cdata');
      const raw = bounds(text.value.source);
      // The last opening element before the raw text is either its immediate
      // parent or a completed descendant of that parent. Walk only ancestors.
      let low = 0, high = intervals.length;
      while (low + 1 < high) { const middle = (low + high) >>> 1; if (intervals[middle]!.start <= raw[0]) low = middle; else high = middle; }
      let enclosing: typeof intervals[number] | undefined = intervals[low];
      while (enclosing && raw[0] >= enclosing.contentEnd) {
        const parent = syntax.elements[enclosing.index]!.parentIndex;
        enclosing = parent === null ? undefined : intervals[parent];
      }
      if (!enclosing || enclosing.index !== text.parentIndex) throw new Failure('XUI0002');
      inside(raw, [enclosing.contentStart, enclosing.contentEnd]);
      const next = intervals[low + 1];
      if (next && raw[1] > next.start) throw new Failure('XUI0002');
      if (raw[0] < previous) throw new Failure('XUI0002'); previous = raw[1];
    }
  } catch { return failed('XUI0002'); }

  try {
    const frames: XmlFrameCandidate[] = [], references: XmlFileReference[] = [], scripts: XmlInlineScript[] = [];
    const declarations: GlobalDeclaration[] = [], diagnostics: Diagnostic[] = syntaxWarnings;
    let records = 0;
    const count = () => { if (++records > 50000) throw new Failure('XUI0003'); };
    const matches = (element: XmlElement, role: typeof roles[number]) => policy[role].has(key(element.name.namespaceUri, element.name.localName));
    const warning = (element: XmlElement) => diagnostics.push({ code: 'XUI0004', severity: 'warning', message: messages.XUI0004!, source: copySource(element.source) });
    const root = syntax.elements[0]!;
    if (!matches(root, 'roots')) {
      warning(root);
      // Nothing in this file is analyzed, so the input templates are passed on unchanged.
      const passed = new Map<string, XmlTemplate>();
      for (const template of inputTemplates) { count(); template.children.forEach(() => count()); passed.delete(template.name); passed.set(template.name, template); }
      return { ...empty(diagnostics), templates: [...passed.values()] };
    }
    function copyValue(value: XmlValue): XmlValue {
      return { value: value.value, source: copySource(value.source), mappings: value.mappings.map(mapping => {
        count(); return { decodedStart: mapping.decodedStart, decodedEnd: mapping.decodedEnd, kind: mapping.kind, source: copySource(mapping.source) };
      }) };
    }
    const attribute = (element: XmlElement, name: string) => element.attributes.find(a =>
      a.name.namespaceUri === null && a.name.prefix === null && a.name.localName === name)?.value;
    const texts = new Map<number, XmlText[]>(), children = new Set<number>(), frameIndices = new Set<number>();
    for (const element of syntax.elements) if (element.parentIndex !== null) children.add(element.parentIndex);
    // $parent names and templates. See docs/PARENT-NAMES-CLIENT-PROBE.md for the observed rules.
    const elements = syntax.elements, isFrame = elements.map((element, i) => i > 0 && matches(element, 'frameElements'));
    const isVirtual = (i: number): boolean => !!isFrame[i] && attribute(elements[i]!, 'virtual')?.value === 'true';
    // A frame with another virtual value gets XUI0004; names that depend on it stay unknown.
    const ambiguous = (i: number): boolean => { const value = attribute(elements[i]!, 'virtual')?.value; return value !== undefined && value !== 'true' && value !== 'false'; };
    // Nearest frame ancestor; whether a named non-frame element lies between; whether inside a template.
    const frameParent: (number | null)[] = [], opaque: boolean[] = [], inTemplate: boolean[] = [];
    const kids: number[][] = elements.map(() => []);
    for (const [i, element] of elements.entries()) {
      const p = element.parentIndex;
      if (p === null) { frameParent.push(null); opaque.push(false); inTemplate.push(false); continue; }
      kids[p]!.push(i);
      if (isFrame[p]) { frameParent.push(p); opaque.push(false); inTemplate.push(inTemplate[p]! || !!isVirtual(p)); }
      else { frameParent.push(frameParent[p]!); opaque.push(opaque[p]! || (p > 0 && !!attribute(elements[p]!, 'name'))); inTemplate.push(inTemplate[p]!); }
    }
    const resolved: (string | null)[] = [];
    const leading = /^\$parent/iu;
    // What `$parent` becomes in a frame whose nearest frame ancestor is f.
    function prefixAt(f: number): string | null {
      for (;;) {
        const name = attribute(elements[f]!, 'name');
        if (ambiguous(f)) return null;
        if (name) return name.value ? resolved[f] ?? null : null;
        if (attribute(elements[f]!, 'parent') || opaque[f]) return null;
        const p = frameParent[f];
        if (p === null || p === undefined) return 'Top';
        f = p;
      }
    }
    function nameOf(i: number, value: string): string | null {
      if (!leading.test(value)) return value;
      const rest = value.slice(7), p = frameParent[i], parentAttribute = attribute(elements[i]!, 'parent');
      if (opaque[i]) return null;
      if (p === null || p === undefined) {
        if (!parentAttribute) return 'Top' + rest;
        return parentAttribute.value && !parentAttribute.value.includes('$') ? parentAttribute.value + rest : null;
      }
      if (parentAttribute) return null;
      const prefix = prefixAt(p);
      return prefix === null ? null : prefix + rest;
    }
    const templates = new Map<string, XmlTemplate>();
    for (const template of inputTemplates) { templates.delete(template.name); templates.set(template.name, template); }
    const ownTemplates = new Set<XmlTemplate>();
    const inheritedNames = (i: number) => (attribute(elements[i]!, 'inherits')?.value ?? '').split(',').map(value => value.trim()).filter(Boolean);
    function inherit(i: number, entries: XmlTemplateChild[], anchor: number | null) {
      for (const name of inheritedNames(i)) {
        const template = templates.get(name);
        if (!template) continue;
        const offset = entries.length;
        for (const child of template.children) {
          count(); entries.push({ name: child.name, parentRelative: child.parentRelative,
            parent: child.parent === null ? anchor : child.parent + offset, source: copySource(child.source) });
        }
      }
    }
    function defineTemplate(t: number, name: XmlValue) {
      const entries: XmlTemplateChild[] = [];
      inherit(t, entries, null);
      // Preorder walk, so that every entry's parent comes before it.
      const stack: [number, number | null][] = kids[t]!.map(k => [k, null] as [number, number | null]).reverse();
      while (stack.length) {
        const [d, anchor] = stack.pop()!;
        let below = anchor;
        const element = elements[d]!, childName = attribute(element, 'name');
        if (isFrame[d]) {
          if (isVirtual(d)) continue;
          if (ambiguous(d)) {
            count(); entries.push({ name: null, parentRelative: true, parent: anchor, source: copySource(element.source) });
            below = entries.length - 1;
          } else if (childName && childName.value) {
            const relative = leading.test(childName.value);
            const unknown = relative && !!attribute(element, 'parent');
            count(); entries.push({ name: unknown ? null : relative ? childName.value.slice(7) : childName.value,
              parentRelative: relative, parent: anchor, source: copySource(childName.source) });
            below = entries.length - 1;
          } else if (childName || attribute(element, 'parent')) {
            count(); entries.push({ name: null, parentRelative: true, parent: anchor, source: copySource(element.source) });
            below = entries.length - 1;
          }
          if (!ambiguous(d)) inherit(d, entries, below);
        } else if (childName) {
          count(); entries.push({ name: null, parentRelative: true, parent: anchor, source: copySource(element.source) });
          below = entries.length - 1;
        }
        for (const k of [...kids[d]!].reverse()) stack.push([k, below]);
      }
      count();
      const template: XmlTemplate = { name: name.value, children: entries, source: copySource(elements[t]!.source) };
      templates.delete(name.value); templates.set(name.value, template); ownTemplates.add(template);
    }
    // A template child with a fixed name is one global, however many frames inherit the template.
    const instantiated = new Set<string>();
    function declare(name: string, source: SourceReference) {
      count();
      const copied = conditions.map(condition => {
        count(); return { providerId: condition.providerId, name: condition.name, raw: condition.raw, source: copySource(condition.source),
          values: condition.values.map(value => { count(); return value; }) };
      });
      declarations.push({ name, addonId, kind: 'frame', activationState: 'unknown', source: copySource(source),
        ...(copied.length ? { conditions: copied } : {}) });
    }
    // Declarations for the template children that frame i creates.
    function instantiate(i: number) {
      const anchor = prefixAt(i);
      for (const name of inheritedNames(i)) {
        const template = templates.get(name);
        if (!template) continue;
        const names: (string | null)[] = [];
        for (const child of template.children) {
          count();
          const base = child.parent === null ? anchor : names[child.parent] ?? null;
          const value = child.name === null ? null : !child.parentRelative ? child.name : base === null ? null : base + child.name;
          names.push(value);
          if (!value || value.includes('$')) continue;
          const once = JSON.stringify([value, child.source]);
          if (instantiated.has(once)) continue;
          instantiated.add(once); declare(value, child.source);
        }
      }
    }
    for (const text of syntax.text) { const group = texts.get(text.parentIndex) ?? []; group.push(text); texts.set(text.parentIndex, group); }
    function body(element: XmlElement, i: number, kind: XmlInlineScript['kind']) {
      count();
      let value = '';
      const mappings: XmlValue['mappings'][number][] = [];
      for (const part of texts.get(i) ?? []) {
        const shift = value.length;
        for (const mapping of part.value.mappings) {
          count(); mappings.push({ decodedStart: mapping.decodedStart + shift, decodedEnd: mapping.decodedEnd + shift,
            kind: mapping.kind, source: copySource(mapping.source) });
        }
        value += part.value.value;
      }
      const start = element.openSource.range.end, end = element.closeSource?.range.start ?? start;
      scripts.push({ elementIndex: i, kind, source: copySource(element.source), body: { value, mappings,
        source: { file, range: { start: { line: start.line, column: start.column }, end: { line: end.line, column: end.column } } } } });
    }
    for (const [i, element] of syntax.elements.entries()) {
      if (i > 0 && matches(element, 'frameElements')) {
        count(); frameIndices.add(i);
        const name = attribute(element, 'name'), virtual = attribute(element, 'virtual'), inherits = attribute(element, 'inherits');
        let declarationIndex: number | null = null;
        resolved[i] = name && name.value && !inTemplate[i] && !ambiguous(i) ? nameOf(i, name.value) : null;
        if (virtual && virtual.value !== 'true' && virtual.value !== 'false') warning(element);
        else if (!virtual || virtual.value === 'false') {
          // A frame inside a template is created only by a frame that inherits it (see instantiate).
          const value = inTemplate[i] ? null : name && name.value && !name.value.includes('$') ? name.value : name ? resolved[i] : null;
          if (value && !value.includes('$')) { declarationIndex = declarations.length; declare(value, name!.source); }
          if (!inTemplate[i]) instantiate(i);
        } else if (name && name.value && !name.value.includes('$') && !inTemplate[i]) defineTemplate(i, name);
        frames.push({ elementIndex: i, name: name ? copyValue(name) : null, virtual: virtual ? copyValue(virtual) : null,
          inherits: inherits ? copyValue(inherits) : null, source: copySource(element.source), declarationIndex });
      }
      const include = element.parentIndex === 0 && matches(element, 'includeElements');
      const script = element.parentIndex === 0 && matches(element, 'scriptElements');
      if (include || script) {
        const target = attribute(element, 'file');
        if (target) {
          count(); references.push({ elementIndex: i, kind: include ? 'include' : 'script', target: copyValue(target), source: copySource(element.source) });
          if (!target.value) warning(element);
        } else if (include) warning(element);
        if (script) {
          if (children.has(i) || (target && (texts.get(i) ?? []).some(t => /[^ \t\r\n]/u.test(t.value.value)))) warning(element);
          else if (!target) body(element, i, 'chunk');
        }
      }
      const parent = element.parentIndex === null ? undefined : syntax.elements[element.parentIndex];
      if (parent && matches(parent, 'handlerContainers') && parent.parentIndex !== null && frameIndices.has(parent.parentIndex)) {
        // An unlisted name may hold Lua that this policy skips, so report it.
        if (!matches(element, 'handlerElements') || attribute(element, 'file') || children.has(i)) warning(element);
        else body(element, i, 'handler');
      } else if (matches(element, 'handlerContainers') && children.has(i) && !frameIndices.has(element.parentIndex!)) {
        // Every handler in this container is skipped with its unlisted owner.
        warning(element);
      }
    }
    // Templates passed on from the input count toward the output limit too.
    for (const template of templates.values()) if (!ownTemplates.has(template)) { count(); template.children.forEach(() => count()); }
    const outputTemplates = [...templates.values()];
    return { schemaVersion: 1, complete: diagnostics.every(d => d.code === 'XML0006'), frames, references, scripts, declarations, diagnostics,
      templates: outputTemplates };
  } catch (error) { return failed(error instanceof Failure && error.code === 'XUI0003' ? 'XUI0003' : 'XUI0002'); }
}

/** One ordered original contribution to a decoded range; points may be anchors. @public */
export interface XmlMappedSourcePart {
  readonly decodedRange: SourceRange;
  readonly kind: 'literal' | 'entity' | 'normalized' | 'anchor';
  readonly source: SourceReference;
}
/** One query occurrence with disjoint source parts retained in original order. @public */
export interface XmlSourceMapping {
  readonly decodedRange: SourceRange;
  readonly parts: readonly XmlMappedSourcePart[];
}
/** Batch-atomic owned source mappings, independent from Lua or loader semantics. @public */
export interface XmlSourceMappingResult {
  readonly schemaVersion: 1;
  readonly complete: boolean;
  readonly mappings: readonly XmlSourceMapping[];
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * Map decoded UTF-16 ranges to ordered original XML contributions without
 * parsing XML or Lua, executing source or resolving references. Literal parts
 * clip by offset; entity/normalized intersections retain whole raw spans.
 * Point seams prefer the next contribution; EOF excludes trailing raw gaps.
 * Decoded endpoints follow Lua's CRLF canonicalization: a part boundary
 * between CR and LF collapses to the break start without losing raw parts.
 * Snapshot documented own fields and dense own numeric cells once. Original
 * and decoded input are each limited to 1 Mi units, source-file strings to
 * 1 Mi consumed and emitted units, and arrays to 50,000 cells. Combined output
 * mappings/parts are limited to 50,000 records before allocation. Every failure
 * returns no mappings. Native getters remain caller code, not sandboxed input.
 * @public
 */
export function mapXmlValueRanges(
  content: string, sourcePath: string, value: XmlValue, ranges: readonly SourceRange[],
): XmlSourceMappingResult {
  const maximum = 1024 * 1024;
  const file = typeof sourcePath === 'string' && sourcePath.length <= maximum ? sourcePath : '';
  const failure = (code: 'XUI0001' | 'XUI0003'): XmlSourceMappingResult => ({
    schemaVersion: 1, complete: false, mappings: [], diagnostics: [{ code, severity: 'error',
      message: code === 'XUI0003' ? 'XML analysis resource limit exceeded.' : 'Invalid XML analysis input projection.',
      source: { file, range: { start: { line: 0, column: 0 }, end: { line: 0, column: 0 } } },
    }],
  });
  try {
    if (typeof sourcePath === 'string' && sourcePath.length > maximum) throw new Failure('XUI0003');
    if (typeof content !== 'string' || !file) throw new Failure('XUI0001');
    if (content.length > maximum) throw new Failure('XUI0003');
    let sourceUnits = 0;
    function sourceFile(value: unknown): string {
      if (typeof value !== 'string') throw new Failure('XUI0001');
      if (value.length > maximum - sourceUnits) throw new Failure('XUI0003');
      sourceUnits += value.length;
      return value;
    }
    sourceFile(file);
    function takePoint(value: unknown) {
      const line = own(value, 'line'), column = own(value, 'column');
      if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column) || (line as number) < 0 || (column as number) < 0) {
        throw new Failure('XUI0001');
      }
      return { line: line as number, column: column as number };
    }
    function takeRange(value: unknown): SourceRange {
      const start = takePoint(own(value, 'start')), end = takePoint(own(value, 'end'));
      if (end.line < start.line || (end.line === start.line && end.column < start.column)) throw new Failure('XUI0001');
      return { start, end };
    }
    // Nothing below validation refers to caller records. In particular, source
    // getters and array iterators cannot substitute records during emission.
    const decoded = own(value, 'value');
    if (typeof decoded !== 'string') throw new Failure('XUI0001');
    if (decoded.length > maximum) throw new Failure('XUI0003');
    const enclosing = sourceSnapshot(own(value, 'source'), sourceFile);
    const selectedMappings = optionArray(own(value, 'mappings'), 50000);
    const selectedRanges = optionArray(ranges, 50000);
    const mappings = selectedMappings.map(mapping => ({
      start: own(mapping, 'decodedStart'), end: own(mapping, 'decodedEnd'), kind: own(mapping, 'kind'),
      source: sourceSnapshot(own(mapping, 'source'), sourceFile),
    }));
    const queries = selectedRanges.map(takeRange);

    function index(text: string, finalLine = text.length) {
      const ends: number[] = [];
      const lineBreak = /\r\n?|\n/gu;
      for (let match; (match = lineBreak.exec(text)) !== null;) {
        ends.push(match.index);
        // Mapping bounds must lie within the enclosing source range.
        if (ends.length > finalLine) break;
      }
      if (ends.length <= finalLine) ends.push(text.length);
      function startOf(line: number): number {
        if (line === 0) return 0;
        const previousEnd = ends[line - 1]!;
        return previousEnd + (text[previousEnd] === '\r' && text[previousEnd + 1] === '\n' ? 2 : 1);
      }
      function offset(point: { line: number; column: number }): number {
        const end = ends[point.line];
        if (end === undefined) throw new Failure('XUI0001');
        const start = startOf(point.line);
        if (point.column > end - start) throw new Failure('XUI0001');
        return start + point.column;
      }
      function position(offset: number) {
        // Match the existing Lua public converter at an interior CRLF offset.
        if (offset > 0 && text[offset] === '\n' && text[offset - 1] === '\r') offset--;
        let low = 0, high = ends.length - 1;
        while (low < high) {
          const middle = (low + high) >>> 1;
          if (ends[middle]! < offset) low = middle + 1; else high = middle;
        }
        return { line: low, column: offset - startOf(low) };
      }
      return { offset, position };
    }
    const rawIndex = index(content, enclosing.range.end.line), decodedIndex = index(decoded);
    function rawBounds(source: SourceReference): [number, number] {
      if (source.file !== file) throw new Failure('XUI0001');
      return [rawIndex.offset(source.range.start), rawIndex.offset(source.range.end)];
    }
    const outer = rawBounds(enclosing);
    const validated: { start: number; end: number; kind: 'literal' | 'entity' | 'normalized'; rawStart: number; rawEnd: number }[] = [];
    let decodedEnd = 0, rawEnd = outer[0];
    const predefined: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&apos;': "'", '&quot;': '"' };
    for (const mapping of mappings) {
      const start = mapping.start, end = mapping.end, kind = mapping.kind;
      if (start !== decodedEnd || !Number.isSafeInteger(end) || (end as number) <= decodedEnd || (end as number) > decoded.length) {
        throw new Failure('XUI0001');
      }
      const [a, b] = rawBounds(mapping.source);
      if (a < rawEnd || b <= a || a < outer[0] || b > outer[1]) throw new Failure('XUI0001');
      const spelling = content.slice(a, b), part = decoded.slice(decodedEnd, end as number);
      if (kind === 'literal') {
        if (spelling !== part || spelling.includes('\r')) throw new Failure('XUI0001');
      } else if (kind === 'normalized') {
        const cr = /^(?:\r|\r\n)$/u.test(spelling);
        if (!(cr && (part === '\n' || part === ' ')) && !(/^[\t\n]$/u.test(spelling) && part === ' ')) {
          throw new Failure('XUI0001');
        }
      } else if (kind === 'entity') {
        let expected = Object.hasOwn(predefined, spelling) ? predefined[spelling] : undefined;
        if (expected === undefined) {
          const numeric = /^&#(?:x([0-9A-Fa-f]+)|([0-9]+));$/u.exec(spelling);
          if (!numeric) throw new Failure('XUI0001');
          const scalar = Number.parseInt(numeric[1] ?? numeric[2]!, numeric[1] === undefined ? 10 : 16);
          if (!(scalar === 9 || scalar === 10 || scalar === 13 || (scalar >= 0x20 && scalar <= 0xD7FF) ||
              (scalar >= 0xE000 && scalar <= 0xFFFD) || (scalar >= 0x10000 && scalar <= 0x10FFFF))) throw new Failure('XUI0001');
          expected = String.fromCodePoint(scalar);
        }
        if (part !== expected) throw new Failure('XUI0001');
      } else throw new Failure('XUI0001');
      validated.push({ start: decodedEnd, end: end as number, kind, rawStart: a, rawEnd: b });
      decodedEnd = end as number; rawEnd = b;
    }
    if (decodedEnd !== decoded.length) throw new Failure('XUI0001');
    const queryOffsets = queries.map(query => ({ start: decodedIndex.offset(query.start), end: decodedIndex.offset(query.end) }));
    let outputRecords = 0, outputUnits = 0;
    function record() { if (++outputRecords > 50000) throw new Failure('XUI0003'); }
    function decodedRange(start: number, end: number): SourceRange {
      return { start: decodedIndex.position(start), end: decodedIndex.position(end) };
    }
    function part(start: number, end: number, kind: XmlMappedSourcePart['kind'], rawStart: number, rawEnd: number): XmlMappedSourcePart {
      record();
      if (file.length > maximum - outputUnits) throw new Failure('XUI0003');
      outputUnits += file.length;
      return { decodedRange: decodedRange(start, end), kind, source: { file,
        range: { start: rawIndex.position(rawStart), end: rawIndex.position(rawEnd) } } };
    }
    function firstAfter(offset: number): number {
      let low = 0, high = validated.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (validated[middle]!.end <= offset) low = middle + 1; else high = middle;
      }
      return low;
    }
    const result: XmlSourceMapping[] = [];
    for (const query of queryOffsets) {
      record();
      const parts: XmlMappedSourcePart[] = [];
      if (query.start === query.end) {
        const mapping = validated[firstAfter(query.start)];
        if (!mapping) {
          const anchor = validated.length ? validated[validated.length - 1]!.rawEnd : outer[0];
          parts.push(part(query.start, query.end, 'anchor', anchor, anchor));
        } else if (query.start > mapping.start && mapping.kind === 'entity') {
          parts.push(part(query.start, query.end, 'entity', mapping.rawStart, mapping.rawEnd));
        } else {
          const anchor = mapping.kind === 'literal' ? mapping.rawStart + query.start - mapping.start : mapping.rawStart;
          parts.push(part(query.start, query.end, 'anchor', anchor, anchor));
        }
      } else {
        for (let i = firstAfter(query.start); i < validated.length; i++) {
          const mapping = validated[i]!;
          if (mapping.start >= query.end) break;
          const start = Math.max(query.start, mapping.start), end = Math.min(query.end, mapping.end);
          parts.push(part(start, end, mapping.kind,
            mapping.kind === 'literal' ? mapping.rawStart + start - mapping.start : mapping.rawStart,
            mapping.kind === 'literal' ? mapping.rawStart + end - mapping.start : mapping.rawEnd));
        }
      }
      result.push({ decodedRange: decodedRange(query.start, query.end), parts });
    }
    return { schemaVersion: 1, complete: true, mappings: result, diagnostics: [] };
  } catch (error) { return failure(error instanceof Failure && error.code === 'XUI0003' ? 'XUI0003' : 'XUI0001'); }
}
