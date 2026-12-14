/** Regressions for the findings of the code review of 2026-12-13. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {parseToc} from '@wow-addon/toc-parser';
import {resolveGlobalRegistry} from '@wow-addon/toc-metadata-adapter';
import {analyzeLua} from '@wow-addon/lua-analysis';
import {analyzeXml} from '@wow-addon/xml-analysis';
import {checkFileReferences} from '@wow-addon/file-references';
import {verifyGraphAnalysisReply, emptyGraphCalls} from '../scripts/selected-source-analysis.mjs';
import {createXmlWorker} from '../scripts/xml-worker-client.mjs';

const codes = result => result.diagnostics.map(row => row.code);
const source = file => ({file, range: {start: {line: 0, column: 0}, end: {line: 0, column: 1}}});

test('resolveGlobalRegistry accepts provider declarations of kind game-api', () => {
  const tocPath = 'A/A.toc', id = JSON.stringify(['A', tocPath]);
  const result = resolveGlobalRegistry({schemaVersion: 1, client: 'classic-era', clientFamily: 'classic'}, [{
    logicalAddonId: 'A', addonBaseName: 'A',
    candidates: [{identity: {logicalAddonId: 'A', tocVariantId: id, tocPath, tocSuffix: null, source: source(tocPath)},
      metadata: parseToc('## Interface: 11509\n', tocPath).metadata}],
    selectionPolicy: {schemaVersion: 1, id: 'p', client: 'classic-era', clientFamily: 'classic', suffixPrecedence: [null]},
    providers: [{providerId: 'game', tocVariantId: id, declarations: [
      {name: 'CreateFrame', addonId: 'game@1.15.9.1', kind: 'game-api', activationState: 'unconditional', source: source('game.json')}]}],
  }], {schemaVersion: 1, id: 'c', nameComparison: 'exact', rules: []});
  assert.equal(result.complete, true);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.activeGlobals, ['CreateFrame']);
});

test('Lua comments do not count toward the node limit', () => {
  const content = Array.from({length: 50001}, () => '-- comment').join('\n') + '\nX = 1\n';
  const result = analyzeLua(content, 'A/A.lua', {addonId: 'A'});
  assert.equal(result.complete, true);
  assert.deepEqual(codes(result), []);
  assert.deepEqual(result.declarations.map(row => row.name), ['X']);
});

test('a fixed-name template child is declared once, and only when a frame inherits the template', () => {
  const selector = localName => ({namespaceUri: null, localName});
  const policy = {roots: [selector('Ui')], frameElements: [selector('Frame')], includeElements: [], scriptElements: [],
    handlerContainers: [], handlerElements: []};
  const template = '<Frame name="T" virtual="true"><Frames><Frame name="Fixed"/></Frames></Frame>';
  const unused = analyzeXml(`<Ui>${template}</Ui>`, 'A/x.xml', {addonId: 'A', policy});
  assert.deepEqual(unused.declarations.map(row => row.name), []);
  assert.deepEqual(unused.templates.map(row => row.children.map(child => child.name)), [['Fixed']]);
  const used = analyzeXml(`<Ui>${template}<Frame name="A" inherits="T"/><Frame name="B" inherits="T"/></Ui>`, 'A/x.xml', {addonId: 'A', policy});
  assert.equal(used.complete, true);
  assert.deepEqual(used.declarations.map(row => row.name), ['A', 'Fixed', 'B']);
});

test('TOC0004 needs a value with text, not only spaces', () => {
  assert.deepEqual(codes(parseToc('## SavedVariables: \n## OptionalDeps:   \n## Interface:\n', 'A/A.toc')), []);
  assert.deepEqual(codes(parseToc('## SavedVariables: A, \n', 'A/A.toc')), ['TOC0004']);
});

test('TOC0002 ignores the same SavedVariables name under different conditions', () => {
  const toc = lines => parseToc(lines.join('\n'), 'A/A.toc');
  assert.deepEqual(codes(toc(['## SavedVariables [AllowLoadGameType classic]: DB', '## SavedVariables [AllowLoadGameType mainline]: DB'])), []);
  assert.deepEqual(codes(toc(['## SavedVariables [AllowLoadGameType classic]: DB', '## SavedVariables [allowloadgametype CLASSIC]: DB'])), ['TOC0002']);
  assert.deepEqual(codes(toc(['## SavedVariables: DB', '## SavedVariablesPerCharacter [AllowLoadGameType classic]: DB'])), ['TOC0002']);
  assert.deepEqual(codes(toc(['## SavedVariables [AllowLoadGameType classic]: DB', '## SavedVariables: DB'])), ['TOC0002']);
  // The values of a condition are a set: another order is the same condition.
  assert.deepEqual(codes(toc(['## SavedVariables [AllowLoadGameType classic,mainline]: DB',
    '## SavedVariables [AllowLoadGameType mainline, classic]: DB'])), ['TOC0002']);
});

test('the TOC line limit counts the 1024 bytes of the UTF-8 line', () => {
  const ascii = parseToc(`## Title: ${'a'.repeat(1024 - 10)}\n`, 'A/A.toc');
  assert.deepEqual(codes(ascii), []);
  // 400 three-byte characters are 1210 bytes with the field name, but only 410 UTF-16 units.
  const wide = parseToc(`## Title: ${'中'.repeat(400)}\n`, 'A/A.toc');
  assert.deepEqual(codes(wide), ['TOC0005']);
  assert.equal(wide.metadata.directives[0].value, '中'.repeat(338));
  // A four-byte character that does not fit whole is left out whole.
  const emoji = parseToc(`## Title: ${'a'.repeat(1012)}😀\n`, 'A/A.toc');
  assert.equal(emoji.metadata.directives[0].value, 'a'.repeat(1012));
});

test('the TOC verifier of the selected-source tool accepts hyphen and Forever suffixes and the new warnings', () => {
  const receipts = () => {const result = emptyGraphCalls(); result.parseToc.invoked = result.parseToc.returned = 1; return result;};
  const xmlPolicy = JSON.parse(readFileSync(new URL('../examples/xml-provider-profile.json', import.meta.url), 'utf8')).policy;
  const inlineProfile = JSON.parse(readFileSync(new URL('../examples/xml-inline-lua-profile.json', import.meta.url), 'utf8'));
  for (const [sourcePath, content] of [['Shared/Shared-Vanilla.toc', 'One.lua'], ['Shared/Shared_Forever.toc', 'One.lua'],
    ['Shared/Shared.toc', `## SavedVariables: \n## Title: ${'中'.repeat(400)}\n## SavedVariables [AllowLoadGameType classic]: DB\n` +
      '## SavedVariables [AllowLoadGameType mainline]: DB'],
    ['Shared/Shared.toc', '## SavedVariables [AllowLoadGameType classic,mainline]: DB\n## SavedVariables [AllowLoadGameType mainline,classic]: DB']]) {
    const input = {language: 'toc', content, sourcePath, addonId: 'A', conditions: [], luaProfile: 'bounded', allowShebang: false,
      xmlPolicy, inlineProfile};
    const reply = {result: {language: 'toc', parsed: parseToc(content, sourcePath)}, confirmedApiCalls: receipts(), failure: null};
    assert.doesNotThrow(() => verifyGraphAnalysisReply(reply, input), sourcePath);
  }
});

test('a file reference may differ from the file in the case of a non-ASCII letter', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wow-sdk-case-'));
  try {
    fs.writeFileSync(path.join(root, 'Ärger.lua'), '');
    fs.writeFileSync(path.join(root, 'Straße.lua'), '');
    const reference = file => ({path: file, directories: [''], source: source('A.toc')});
    const report = await checkFileReferences(root, [reference('ärger.lua'), reference('Ärger.lua'), reference('STRASSE.lua')]);
    assert.deepEqual(report.results.map(row => row.status), ['case-mismatch', 'found', 'missing']);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

test('the XML worker rejects a request that is not an object without starting a child or a deadline', async () => {
  let spawned = 0;
  const worker = createXmlWorker({spawnProcess: () => { spawned++; throw new Error('not expected'); }});
  for (const request of [null, undefined, 'text', []]) {
    await assert.rejects(worker.analyze(request), {message: 'xml-worker-protocol'});
  }
  assert.equal(spawned, 0);
  await worker.close();
});

test('the game API dump AddOn does not list the members of _G a second time', () => {
  const lua = readFileSync(new URL('../examples/game-api-names/SDKGameApiDump/SDKGameApiDump.lua', import.meta.url), 'utf8');
  assert.match(lua, /kind == "table" and value ~= _G and not isWidget\(value\)/u);
});
