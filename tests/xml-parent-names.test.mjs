// $parent names and XML templates, as observed on Classic Era 1.15.9 (build 71313).
// See docs/PARENT-NAMES-CLIENT-PROBE.md. The fixtures are the probe's own XML files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyzeXml } from '@wow-addon/xml-analysis';

const ns = 'http://www.blizzard.com/wow/ui/';
const ui = localName => ({ namespaceUri: ns, localName });
const plain = localName => ({ namespaceUri: null, localName });
const policy = selector => ({ roots: [selector('Ui')],
  frameElements: ['Frame', 'FontString', 'Texture', 'AnimationGroup', 'Alpha'].map(selector),
  includeElements: [selector('Include')], scriptElements: [selector('Script')],
  handlerContainers: [selector('Scripts')], handlerElements: [selector('OnLoad')] });
const fixture = name => fs.readFileSync(new URL(`./fixtures/xml-parent-names/${name}`, import.meta.url), 'utf8');
const analyze = (content, extra = {}, file = 'Fixture.xml') => analyzeXml(content, file, { addonId: 'Probe', policy: policy(plain), ...extra });
const names = result => result.declarations.map(d => d.name);
function text(content, source) {
  const lines = content.split(/\r\n|\r|\n/u);
  assert.equal(source.range.start.line, source.range.end.line);
  return lines[source.range.start.line].slice(source.range.start.column, source.range.end.column);
}

test('the probe files give the names that the client created', () => {
  const options = { addonId: 'SDKProbe79', policy: policy(ui) };
  const lib = analyzeXml(fixture('LibTemplates.xml'), 'Lib/Templates.xml', { ...options, addonId: 'SDKProbe79Lib' });
  const first = analyzeXml(fixture('Probe1.xml'), 'Probe1.xml', { ...options, templates: lib.templates });
  const second = analyzeXml(fixture('Probe2.xml'), 'Probe2.xml', { ...options, templates: first.templates });
  for (const result of [lib, first, second]) assert.equal(result.complete, true, JSON.stringify(result.diagnostics));
  const observed = JSON.parse(fixture('observed-globals.json'));
  // Two observed names contain `$` and are not valid Lua names, so they get no declaration.
  const expected = observed.filter(name => !name.includes('$'));
  assert.equal(expected.length, 46);
  assert.deepEqual([...new Set([...names(lib), ...names(first), ...names(second)])].sort(), expected);
  assert.deepEqual(lib.templates.map(t => t.name), ['Sdk79T8c']);
  assert.deepEqual(second.templates.map(t => t.name),
    ['Sdk79T8c', 'Sdk79T6', 'Sdk79T7a', 'Sdk79T7b', 'Sdk79T7c', 'Sdk79T7d', 'Sdk79T8a', 'Sdk79T9', 'Sdk79T8b']);
});

test('$parent uses the nearest named ancestor, the parent attribute or Top', () => {
  const content = '<Ui><Frame name="A"><Frames><Frame><Frames><Frame name="$parentB"/></Frames></Frame>' +
    '<Frame name="$PARENTC"><Layers><Layer><Texture name="$ParentD"/></Layer></Layers></Frame>' +
    '<Frame name="E$parentF"/><Frame name="$parentG$parent"/></Frames>' +
    '<Animations><AnimationGroup name="$parentH"><Alpha name="$parentI"/></AnimationGroup></Animations></Frame>' +
    '<Frame name="$parentJ" parent="UIParent"/><Frame name="$parentK"/><Frame><Frames><Frame name="$parentL"/></Frames></Frame></Ui>';
  const result = analyze(content);
  assert.equal(result.complete, true);
  assert.deepEqual(names(result), ['A', 'AB', 'AC', 'ACD', 'AH', 'AHI', 'UIParentJ', 'TopK', 'TopL']);
  // Each declaration points to the name as written.
  assert.deepEqual(result.declarations.map(d => text(content, d.source)),
    ['A', '$parentB', '$PARENTC', '$ParentD', '$parentH', '$parentI', '$parentJ', '$parentK', '$parentL']);
  assert.deepEqual(result.frames.filter(f => f.declarationIndex === null).map(f => f.name?.value ?? null),
    [null, 'E$parentF', '$parentG$parent', null]);
});

test('names that depend on untested rules stay unknown', () => {
  const content = '<Ui><Frame name="A"><Frames><Frame name="$parentB" parent="UIParent"/>' +
    '<Frame parent="UIParent"><Frames><Frame name="$parentC"/></Frames></Frame></Frames>' +
    '<Other name="X"><Frame name="$parentD"/></Other></Frame>' +
    '<Frame parent="UIParent"><Frames><Frame name="$parentE"/></Frames></Frame>' +
    '<Frame name="$parentF" parent="$parentG"/><Frame name="$parentH" parent=""/></Ui>';
  const result = analyze(content);
  assert.equal(result.complete, true);
  assert.deepEqual(names(result), ['A']);
  // A frame whose own name is unknown makes its $parent children unknown too.
  assert.deepEqual(names(analyze('<Ui><Frame name="$parentA" parent="P"><Frames><Frame name="$parentB" parent="Q">' +
    '<Frames><Frame name="$parentD"/></Frames></Frame><Frame name="$parentC"/></Frames></Frame></Ui>')), ['PA', 'PAC']);
});

test('template children are named after the inheriting frame', () => {
  const content = '<Ui><Frame name="Base" virtual="true"><Frames><Frame name="$parentA"/></Frames></Frame>' +
    '<Frame name="T" virtual="true" inherits="Base"><Frames><Frame><Frames><Frame name="$parentB" inherits="Base"/></Frames></Frame>' +
    '<Frame name="Fixed"/></Frames><Layers><Layer><Texture name="$parentTex"/></Layer></Layers></Frame>' +
    '<Frame name="Two" virtual="true"><Frames><Frame name="$parentZ"/></Frames></Frame>' +
    '<Frame name="I" inherits="T, Two"/><Frame inherits="T"/>' +
    '<Frame name="P"><Frames><Frame name="$parentQ" inherits="Base"/></Frames></Frame>' +
    '<Frame name="Early" inherits="Late"/><Frame name="Late" virtual="true"><Frames><Frame name="$parentL"/></Frames></Frame>' +
    '<Frame name="Unknown" inherits="Blizzard, base"/></Ui>';
  const result = analyze(content);
  assert.equal(result.complete, true);
  // A frame inside a template is declared only for an inheriting frame, and a fixed name only once.
  assert.deepEqual(names(result), [
    'I', 'IA', 'IB', 'IBA', 'Fixed', 'ITex', 'IZ',
    'TopA', 'TopB', 'TopBA', 'TopTex',
    'P', 'PQ', 'PQA',
    'Early', 'Unknown']);
  // Template children point to their place in the template.
  const ia = result.declarations[1], fixed = result.declarations[4];
  assert.equal(text(content, ia.source), '$parentA');
  assert.equal(ia.source.range.start.column, content.indexOf('$parentA'));
  assert.equal(fixed.source.range.start.column, content.indexOf('Fixed'));
  assert.deepEqual(result.templates.map(t => [t.name, t.children.length]), [['Base', 1], ['T', 5], ['Two', 1], ['Late', 1]]);
  assert.deepEqual(result.templates[1].children.map(c => [c.name, c.parentRelative, c.parent]),
    [['A', true, null], ['B', true, null], ['A', true, 1], ['Fixed', false, null], ['Tex', true, null]]);
});

test('templates from earlier files are used, copied and passed on', () => {
  const first = analyze('<Ui><Frame name="T" virtual="true"><Frames><Frame name="$parentA"/><Frame name="$parentB" parent="X"/>' +
    '<Frame name="$parentB"><Frames><Frame name="$parentC"/></Frames></Frame></Frames></Frame></Ui>', {}, 'First.xml');
  const second = analyze('<Ui><Frame name="I" inherits="T"/><Frame name="T" virtual="true"/><Frame name="J" inherits="T"/></Ui>',
    { templates: first.templates }, 'Second.xml');
  assert.deepEqual(names(second), ['I', 'IA', 'IB', 'IBC', 'J']);
  assert.equal(second.declarations[1].source.file, 'First.xml');
  // A later definition with the same name replaces the earlier one.
  assert.deepEqual(second.templates.map(t => [t.name, t.children.length]), [['T', 0]]);
  // The unknown child keeps its place, so that its own children stay unknown.
  assert.deepEqual(first.templates[0].children.map(c => c.name), ['A', null, 'B', 'C']);
  assert.notEqual(second.declarations[1].source, first.templates[0].children[0].source);
  const frozen = structuredClone(first.templates);
  for (const t of frozen) { Object.freeze(t.children); t.children.forEach(Object.freeze); Object.freeze(t); }
  assert.deepEqual(names(analyze('<Ui><Frame name="K" inherits="T"/></Ui>', { templates: frozen })), ['K', 'KA', 'KB', 'KBC']);
  assert.deepEqual(analyze('<Ui/>').templates, []);
});

test('invalid template input is rejected', () => {
  const source = { file: 'T.xml', range: { start: { line: 0, column: 0 }, end: { line: 0, column: 1 } } };
  const child = { name: 'A', parentRelative: true, parent: null, source };
  for (const templates of [null, {}, [null], [{ name: '', children: [], source }], [{ name: 'T', children: {}, source }],
    [{ name: 'T', children: [{ ...child, parent: 0 }], source }], [{ name: 'T', children: [{ ...child, parentRelative: 1 }], source }],
    [{ name: 'T', children: [{ ...child, name: 1 }], source }], [{ name: 'T', children: [child] }],
    [{ name: 'T', children: [{ ...child, source: { file: '' } }], source }]]) {
    const result = analyze('<Ui><Frame name="A"/></Ui>', { templates });
    assert.deepEqual(result.diagnostics.map(d => d.code), ['XUI0001'], JSON.stringify(templates));
    assert.deepEqual([result.declarations, result.templates], [[], []]);
  }
});

test('template expansion stays within the output limit', () => {
  let content = '<Ui><Frame name="T0" virtual="true"><Frames><Frame name="$parentA"/><Frame name="$parentB"/></Frames></Frame>';
  for (let i = 1; i < 20; i++) content += `<Frame name="T${i}" virtual="true" inherits="T${i - 1}, T${i - 1}"/>`;
  content += '<Frame name="I" inherits="T19"/></Ui>';
  assert.deepEqual(analyze(content).diagnostics.map(d => d.code), ['XUI0003']);
});

test('a frame with another virtual value makes the names below it unknown', () => {
  const content = '<Ui><Frame name="A" virtual="TRUE"><Frames><Frame name="$parentB"/></Frames></Frame>' +
    '<Frame name="T" virtual="true"><Frames><Frame name="$parentBad" virtual="yes" inherits="U"><Frames><Frame name="$parentC"/>' +
    '<Frame name="Fixed"/></Frames></Frame></Frames></Frame>' +
    '<Frame name="U" virtual="true"><Frames><Frame name="$parentU"/></Frames></Frame><Frame name="I" inherits="T"/></Ui>';
  const result = analyze(content);
  assert.deepEqual(result.diagnostics.map(d => d.code), ['XUI0004', 'XUI0004']);
  // Fixed is declared for I, which inherits the template, not where the template is defined.
  assert.deepEqual(names(result), ['I', 'Fixed']);
  assert.deepEqual(result.templates[0].children.map(c => [c.name, c.parent]), [[null, null], ['C', 0], ['Fixed', 0]]);
});

test('templates passed on from the input count toward the output limit', () => {
  const source = { file: 'T.xml', range: { start: { line: 0, column: 0 }, end: { line: 0, column: 1 } } };
  const children = Array.from({ length: 49000 }, () => ({ name: 'A', parentRelative: true, parent: null, source }));
  const templates = [{ name: 'Big', children, source }];
  assert.equal(analyze('<Ui><Frame name="A"/></Ui>', { templates }).complete, true);
  const frames = '<Frame name="F"/>'.repeat(1500);
  assert.deepEqual(analyze(`<Ui>${frames}</Ui>`, { templates }).diagnostics.map(d => d.code), ['XUI0003']);
});

test('the repository XML check derives the same names and templates, also for long template chains', async () => {
  const { parseXml } = await import('@wow-addon/xml-parser');
  const { verifyXmlProvider } = await import('../scripts/xml-provider-validation.mjs');
  const check = (content, change = result => result) => {
    const options = { addonId: 'Probe', policy: policy(plain) };
    const result = change(structuredClone(analyzeXml(content, 'Fixture.xml', options)));
    return verifyXmlProvider(result, parseXml(content, 'Fixture.xml'), content, 'Fixture.xml', options.policy, { addonId: 'Probe', conditions: [] });
  };
  const content = '<Ui><Frame name="T" virtual="true"><Frames><Frame name="$parentA"><Frames><Frame name="$parentB"/></Frames></Frame>' +
    '<Frame name="Fixed"/></Frames></Frame><Frame name="I" inherits="T"/></Ui>';
  assert.equal(check(content).outcome, 'validated');
  // Wrong template data is caught even when the declarations are right.
  for (const change of [
    result => { result.templates[0].children.pop(); return result; },
    result => { result.templates[0].children[1].parent = null; return result; },
    result => { result.templates[0].children[0].name = 'X'; return result; },
    result => { result.templates[0].children[2].parentRelative = true; return result; },
  ]) assert.throws(() => check(content, change));
  // Empty templates that each inherit the previous one twice give a small result; the check must stay fast.
  let chain = '<Ui><Frame name="T0" virtual="true"/>';
  for (let i = 1; i < 40; i++) chain += `<Frame name="T${i}" virtual="true" inherits="T${i - 1}, T${i - 1}"/>`;
  chain += '<Frame name="I" inherits="T39"/></Ui>';
  const started = Date.now();
  assert.equal(check(chain).outcome, 'validated');
  assert.ok(Date.now() - started < 5000);
});

test('a file whose root is not in the policy passes the input templates on', () => {
  const first = analyze('<Ui><Frame name="T" virtual="true"><Frames><Frame name="$parentA"/></Frames></Frame></Ui>');
  const skipped = analyze('<Other/>', { templates: first.templates });
  assert.deepEqual(skipped.diagnostics.map(d => d.code), ['XUI0004']);
  assert.deepEqual(skipped.templates, first.templates);
  assert.deepEqual(names(analyze('<Ui><Frame name="I" inherits="T"/></Ui>', { templates: skipped.templates })), ['I', 'IA']);
});

test('the repository XML check handles a long chain of templates', async () => {
  const { parseXml } = await import('@wow-addon/xml-parser');
  const { verifyXmlProvider } = await import('../scripts/xml-provider-validation.mjs');
  let content = '<Ui><Frame name="T0" virtual="true"><Frames><Frame name="$parentA"/></Frames></Frame>';
  for (let i = 1; i < 6000; i++) content += `<Frame name="T${i}" virtual="true" inherits="T${i - 1}"/>`;
  content += '<Frame name="I" inherits="T5999"/></Ui>';
  const options = { addonId: 'Probe', policy: policy(plain) };
  const result = analyzeXml(content, 'Fixture.xml', options);
  assert.equal(result.complete, true);
  assert.equal(verifyXmlProvider(result, parseXml(content, 'Fixture.xml'), content, 'Fixture.xml', options.policy,
    { addonId: 'Probe', conditions: [] }).outcome, 'validated');
});
