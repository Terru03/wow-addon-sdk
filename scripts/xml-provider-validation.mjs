/** Tooling-only checks. No corpus text, paths, names or messages are reported. */
import assert from 'node:assert/strict';
import {buildSourceLineIndex} from './source-line-index.mjs';
import {expectedXmlWarnings} from './selected-source-syntax-validation.mjs';

export const XML_PROVIDER_ADDON_ID = 'corpus-xml';
const roles = ['roots', 'frameElements', 'includeElements', 'scriptElements', 'handlerContainers', 'handlerElements'];
const ownKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function validateXmlProviderProfile(profile) {
  assert.ok(ownKeys(profile, ['schemaVersion', 'policy']));
  assert.equal(profile.schemaVersion, 1);
  assert.ok(ownKeys(profile.policy, roles));
  let units = XML_PROVIDER_ADDON_ID.length;
  const selected = new Set();
  for (const role of roles) {
    const list = profile.policy[role];
    assert.ok(Array.isArray(list) && list.length <= 128 && (role !== 'roots' || list.length > 0));
    for (let index = 0; index < list.length; index++) {
      assert.ok(Object.hasOwn(list, index));
      const selector = list[index];
      assert.ok(ownKeys(selector, ['namespaceUri', 'localName']));
      assert.ok(typeof selector.localName === 'string' && selector.localName.length > 0 && !selector.localName.includes(':'));
      assert.ok(selector.namespaceUri === null || (typeof selector.namespaceUri === 'string' && selector.namespaceUri.length > 0));
      units += selector.localName.length + (selector.namespaceUri?.length ?? 0);
      assert.ok(units <= 1024 * 1024);
      const identity = JSON.stringify([selector.namespaceUri, selector.localName]);
      assert.equal(selected.has(identity), false);
      selected.add(identity);
    }
  }
  return profile.policy;
}

/** Validate the whole provider result before returning any aggregate credit. */
export function verifyXmlProvider(result, syntax, content, filename, policy,
  association = { addonId: XML_PROVIDER_ADDON_ID, conditions: [] }, sourceLines) {
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.ok(ownKeys(result, ['schemaVersion', 'complete', 'frames', 'references', 'scripts', 'declarations', 'diagnostics', 'templates']));
  assert.equal(result.schemaVersion, 1);
  assert.equal(typeof result.complete, 'boolean');
  for (const key of ['frames', 'references', 'scripts', 'declarations', 'diagnostics', 'templates']) assert.ok(Array.isArray(result[key]));
  assert.equal(result.complete, result.diagnostics.every(diagnostic => diagnostic.code === 'XML0006'));
  assert.equal(syntax.complete, true);
  const {starts, lengths} = sourceLines ?? buildSourceLineIndex(content);
  const metrics = { frameCandidates: 0, declarations: 0, references: 0, inlineChunks: 0, inlineHandlers: 0,
    checkedSourceReferences: 0, checkedDecodedMappings: 0, diagnosticsByCode: {} };
  function offsets(source) {
    assert.ok(ownKeys(source, ['file', 'range']));
    assert.equal(source.file, filename);
    assert.ok(ownKeys(source.range, ['start', 'end']));
    const positions = [source.range.start, source.range.end].map(position => {
      assert.ok(ownKeys(position, ['line', 'column']));
      assert.ok(Number.isSafeInteger(position.line) && position.line >= 0 && position.line < starts.length);
      assert.ok(Number.isSafeInteger(position.column) && position.column >= 0 && position.column <= lengths[position.line]);
      return starts[position.line] + position.column;
    });
    assert.ok(positions[1] >= positions[0]);
    metrics.checkedSourceReferences++;
    return positions;
  }
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (Object.hasOwn(value, 'file') && Object.hasOwn(value, 'range')) { offsets(value); return; }
    // Inherited sources belong to the caller's validated TOC, not this XML.
    // They are checked by exact equality below, never accepted as arbitrary files.
    for (const [key, child] of Object.entries(value)) if (key !== 'conditions') visit(child);
  }
  visit(result);
  const codes = new Set(), warningSources = new Set();
  const sourceIdentity = source => JSON.stringify([source.file, source.range.start.line, source.range.start.column,
    source.range.end.line, source.range.end.column]);
  // The parser's own warning comes first and is counted with the syntax result, not again here.
  const syntaxWarnings = result.diagnostics.filter(diagnostic => diagnostic.code === 'XML0006');
  const providerDiagnostics = result.diagnostics.slice(syntaxWarnings.length);
  for (const diagnostic of providerDiagnostics) {
    assert.ok(ownKeys(diagnostic, ['code', 'severity', 'message', 'source']));
    assert.ok(['XUI0001', 'XUI0002', 'XUI0003', 'XUI0004'].includes(diagnostic.code));
    assert.equal(diagnostic.severity, diagnostic.code === 'XUI0004' ? 'warning' : 'error');
    assert.equal(typeof diagnostic.message, 'string');
    codes.add(diagnostic.code);
    if (diagnostic.code === 'XUI0004') warningSources.add(sourceIdentity(diagnostic.source));
    metrics.diagnosticsByCode[diagnostic.code] = (metrics.diagnosticsByCode[diagnostic.code] ?? 0) + 1;
  }
  if (['XUI0001', 'XUI0002', 'XUI0003'].some(code => codes.has(code))) {
    assert.equal(result.diagnostics.length, 1);
    for (const key of ['frames', 'references', 'scripts', 'declarations', 'templates']) assert.equal(result[key].length, 0);
    return { outcome: codes.has('XUI0003') ? 'resource' : 'backend', metrics };
  }
  const elements = syntax.elements;
  assert.deepEqual(syntaxWarnings, expectedXmlWarnings(elements));
  const matches = (element, role) => policy[role].some(selector => selector.namespaceUri === element.name.namespaceUri &&
    selector.localName === element.name.localName);
  const attribute = (element, name) => element.attributes.find(value => value.name.namespaceUri === null && value.name.localName === name)?.value ?? null;
  const texts = new Map(), children = new Set();
  for (const text of syntax.text) {
    const list = texts.get(text.parentIndex) ?? []; list.push(text.value); texts.set(text.parentIndex, list);
  }
  for (const element of elements) if (element.parentIndex !== null) children.add(element.parentIndex);
  let records = result.frames.length + result.references.length + result.scripts.length + result.declarations.length +
    result.declarations.length * association.conditions.reduce((sum, condition) => sum + 1 + condition.values.length, 0);
  function mapped(actual, expected) {
    assert.deepEqual(actual, expected);
    records += actual.mappings.length;
    metrics.checkedDecodedMappings += actual.mappings.length;
  }
  const expectedFrames = [], expectedReferences = [], expectedScripts = [], expectedDeclarations = [];
  const expectedWarningSources = new Set();
  const warning = element => expectedWarningSources.add(sourceIdentity(element.source));
  const declare = (value, source) => expectedDeclarations.push({ name: value, addonId: association.addonId, kind: 'frame',
    activationState: 'unknown', source, ...(association.conditions.length ? { conditions: association.conditions } : {}) });
  const valid = value => typeof value === 'string' && value.length > 0 && !value.includes('$');
  // An independent recursive derivation of $parent names and templates (docs/PARENT-NAMES-CLIENT-PROBE.md).
  // A scope is what $parent becomes below an element; `top` means no frame ancestor yet.
  const childList = elements.map(() => []);
  for (const [index, element] of elements.entries()) if (element.parentIndex !== null) childList[element.parentIndex].push(index);
  const isFrame = index => index > 0 && matches(elements[index], 'frameElements');
  const parentPrefix = /^\$parent/iu;
  const virtualOf = index => attribute(elements[index], 'virtual')?.value ?? null;
  const ambiguous = index => isFrame(index) && virtualOf(index) !== null && !['true', 'false'].includes(virtualOf(index));
  const inheritedNames = index => (attribute(elements[index], 'inherits')?.value ?? '').split(',').map(value => value.trim()).filter(Boolean);
  const scopeOf = new Map([[0, { top: true, value: null }]]), templateOf = new Map();
  // Every definition of a template name, with its definition order, so that a template only sees earlier ones.
  const versions = new Map(), orderOf = new Map(), entriesOf = new Map();
  let order = 0, entryCount = 0;
  function lookup(name, before) {
    const list = versions.get(name) ?? [];
    for (let i = list.length - 1; i >= 0; i--) if (orderOf.get(list[i]) < before) return list[i];
    return undefined;
  }
  function ownName(index, scope) {
    const element = elements[index], name = attribute(element, 'name'), parentValue = attribute(element, 'parent');
    if (name === null || name.value === '' || ambiguous(index)) return null;
    if (!parentPrefix.test(name.value)) return name.value;
    const rest = name.value.slice('$parent'.length);
    if (scope.top) return parentValue === null ? `Top${rest}` : valid(parentValue.value) ? parentValue.value + rest : null;
    return parentValue !== null || scope.value === null ? null : scope.value + rest;
  }
  function scopeBelow(index, scope, value) {
    const element = elements[index];
    if (!isFrame(index)) return attribute(element, 'name') !== null && index > 0 ? { top: false, value: null } : scope;
    if (attribute(element, 'name') !== null || ambiguous(index)) return { top: false, value };
    return { top: false, value: attribute(element, 'parent') !== null ? null : scope.top ? 'Top' : scope.value };
  }
  // The named children that a template gives, with parents as indices in the same list. Memoized,
  // so that templates that inherit each other many times cost one derivation each.
  function entries(template) {
    if (entriesOf.has(template)) return entriesOf.get(template);
    const list = [], before = orderOf.get(template);
    const add = entry => { list.push(entry); assert.ok(++entryCount <= 50000); return list.length - 1; };
    const unknown = (index, anchor) => add({ name: null, parentRelative: true, parent: anchor, source: elements[index].source });
    function inheritInto(index, anchor) {
      for (const name of inheritedNames(index)) {
        const found = lookup(name, before);
        if (found === undefined) continue;
        const base = list.length;
        for (const entry of entries(found)) add({ ...entry, parent: entry.parent === null ? anchor : entry.parent + base });
      }
    }
    function visit(index, anchor) {
      const element = elements[index], name = attribute(element, 'name');
      let below = anchor;
      if (isFrame(index)) {
        if (virtualOf(index) === 'true') return;
        if (ambiguous(index)) below = unknown(index, anchor);
        else if (name !== null && name.value !== '') {
          const relative = parentPrefix.test(name.value);
          below = add({ name: !relative ? name.value : attribute(element, 'parent') === null ? name.value.slice('$parent'.length) : null,
            parentRelative: relative, parent: anchor, source: name.source });
        } else if (name !== null || attribute(element, 'parent') !== null) below = unknown(index, anchor);
        if (!ambiguous(index)) inheritInto(index, below);
      } else if (name !== null) below = unknown(index, anchor);
      for (const child of childList[index]) visit(child, below);
    }
    inheritInto(template, null);
    for (const child of childList[template]) visit(child, null);
    entriesOf.set(template, list);
    return list;
  }
  // A template child with a fixed name is one global, however many frames inherit the template.
  const instantiated = new Set();
  function instantiate(index, anchor) {
    for (const name of inheritedNames(index)) {
      const found = lookup(name, Infinity);
      if (found === undefined) continue;
      const names = [];
      for (const entry of entries(found)) {
        const base = entry.parent === null ? anchor : names[entry.parent];
        const value = entry.name === null ? null : !entry.parentRelative ? entry.name : base === null ? null : base + entry.name;
        names.push(value);
        const once = JSON.stringify([value, entry.source]);
        if (valid(value) && !instantiated.has(once)) { instantiated.add(once); declare(value, entry.source); }
      }
    }
  }
  if (!matches(elements[0], 'roots')) warning(elements[0]);
  else for (const [index, element] of elements.entries()) {
    if (index === 0) continue;
    const direct = texts.get(index) ?? [];
    const parentScope = scopeOf.get(element.parentIndex), inTemplate = templateOf.get(element.parentIndex) ?? false;
    let below = scopeBelow(index, parentScope, null);
    if (matches(element, 'frameElements')) {
      const name = attribute(element, 'name'), virtual = attribute(element, 'virtual'), inherits = attribute(element, 'inherits');
      const resolved = inTemplate ? null : ownName(index, parentScope);
      below = scopeBelow(index, parentScope, resolved);
      const literal = name !== null && valid(name.value);
      // A frame inside a template is created only by a frame that inherits it (see instantiate).
      const declares = !inTemplate && (virtual === null || virtual.value === 'false') && (literal || (name !== null && valid(resolved)));
      expectedFrames.push({ elementIndex: index, name, virtual, inherits, source: element.source,
        declarationIndex: declares ? expectedDeclarations.length : null });
      if (declares) declare(literal ? name.value : resolved, name.source);
      if (virtual !== null && !['true', 'false'].includes(virtual.value)) warning(element);
      if (!inTemplate && (virtual === null || virtual.value === 'false')) instantiate(index, below.value);
      if (!inTemplate && virtual?.value === 'true' && literal) {
        orderOf.set(index, ++order);
        versions.set(name.value, [...(versions.get(name.value) ?? []), index]);
        // Derive it now, so that a later template only reads cached entries and the recursion stays shallow.
        entries(index);
      }
      templateOf.set(index, inTemplate || virtual?.value === 'true');
    } else templateOf.set(index, inTemplate);
    scopeOf.set(index, below);
    let kind;
    if (element.parentIndex === 0 && (matches(element, 'includeElements') || matches(element, 'scriptElements'))) {
      const include = matches(element, 'includeElements'), file = attribute(element, 'file');
      if (file !== null) {
        expectedReferences.push({ elementIndex: index, kind: include ? 'include' : 'script', target: file, source: element.source });
        if (file.value.length === 0) warning(element);
      } else if (include) warning(element);
      if (!include) {
        if (children.has(index) || (file !== null && direct.some(value => /[^ \t\r\n]/u.test(value.value)))) warning(element);
        else if (file === null) kind = 'chunk';
      }
    }
    const parent = element.parentIndex === null ? null : elements[element.parentIndex];
    const grandparent = parent?.parentIndex === null || parent?.parentIndex === undefined ? null : elements[parent.parentIndex];
    const ownedBy = owner => Boolean(owner) && owner.parentIndex !== null && matches(owner, 'frameElements');
    if (parent && matches(parent, 'handlerContainers') && ownedBy(grandparent)) {
      if (!matches(element, 'handlerElements') || attribute(element, 'file') !== null || children.has(index)) warning(element);
      else kind = 'handler';
    } else if (matches(element, 'handlerContainers') && children.has(index) && !ownedBy(parent)) warning(element);
    if (kind) {
      let value = '';
      const mappings = [];
      for (const part of direct) {
        for (const mapping of part.mappings) mappings.push({ ...mapping,
          decodedStart: mapping.decodedStart + value.length, decodedEnd: mapping.decodedEnd + value.length });
        value += part.value;
      }
      const start = element.openSource.range.end, end = element.closeSource?.range.start ?? start;
      expectedScripts.push({ elementIndex: index, kind, body: { value,
        source: { file: filename, range: { start, end } }, mappings }, source: element.source });
    }
  }
  assert.equal(result.frames.length, expectedFrames.length);
  assert.equal(result.references.length, expectedReferences.length);
  assert.equal(result.scripts.length, expectedScripts.length);
  assert.deepEqual(result.declarations, expectedDeclarations);
  // Without input templates, the output is this file's templates, each name at its last definition.
  const latest = [...versions.values()].map(list => list.at(-1)).sort((x, y) => orderOf.get(x) - orderOf.get(y));
  assert.deepEqual(result.templates, latest.map(index => ({ name: attribute(elements[index], 'name').value,
    children: entries(index), source: elements[index].source })));
  for (const [index, frame] of result.frames.entries()) {
    assert.deepEqual(frame, expectedFrames[index]);
    for (const key of ['name', 'virtual', 'inherits']) if (frame[key] !== null) mapped(frame[key], expectedFrames[index][key]);
  }
  for (const [index, reference] of result.references.entries()) {
    assert.deepEqual(reference, expectedReferences[index]); mapped(reference.target, expectedReferences[index].target);
  }
  for (const [index, script] of result.scripts.entries()) {
    assert.deepEqual(script, expectedScripts[index]); mapped(script.body, expectedScripts[index].body);
  }
  for (const template of result.templates) records += 1 + template.children.length;
  assert.ok(records <= 50000);
  assert.equal(result.complete, expectedWarningSources.size === 0);
  // Every ambiguous element needs an XUI0004 on its complete original source;
  // reject missing/relocated/extra warnings while allowing multiple causes on
  // one element to have one or several correctly located diagnostics.
  assert.deepEqual(warningSources, expectedWarningSources);
  metrics.frameCandidates = result.frames.length;
  metrics.declarations = result.declarations.length;
  metrics.references = result.references.length;
  metrics.inlineChunks = result.scripts.filter(script => script.kind === 'chunk').length;
  metrics.inlineHandlers = result.scripts.filter(script => script.kind === 'handler').length;
  return { outcome: 'validated', metrics };
}
