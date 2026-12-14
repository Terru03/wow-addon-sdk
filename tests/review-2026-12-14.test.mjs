/** Regressions for the findings of the harness review of 2026-12-14. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseToc} from '@wow-addon/toc-parser';
import {verifyGraphAnalysisReply, emptyGraphCalls} from '../scripts/selected-source-analysis.mjs';

const create = args => spawnSync(process.execPath, ['examples/luals-globals/create.mjs', ...args], {encoding: 'utf8'});

function withAddons(files, body) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'wow-sdk-review-1214-'));
  try {
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(top, file)), {recursive: true});
      fs.writeFileSync(path.join(top, file), text);
    }
    body(top);
  } finally {
    fs.rmSync(top, {recursive: true, force: true});
  }
}

test('a TOC line with only conditions is not a file entry and gives TOC0007', () => {
  const parsed = parseToc('## Interface: 11509\n[AllowLoad Glue]\n   [AllowLoadGameType vanilla]\nCore.lua [AllowLoad Game]\n', 'A/A.toc');
  assert.deepEqual(parsed.metadata.files, ['Core.lua']);
  assert.deepEqual(parsed.metadata.fileEntries.map(entry => entry.path), ['Core.lua']);
  assert.deepEqual(parsed.entries.map(entry => entry.kind), ['directive', 'invalid', 'invalid', 'file', 'blank']);
  assert.deepEqual(parsed.diagnostics.map(row => [row.code, row.severity, row.message, row.source.range.start.line]), [
    ['TOC0007', 'warning', 'File entry has no path', 1],
    ['TOC0007', 'warning', 'File entry has no path', 2],
  ]);
  // The line is not a source of metadata either.
  assert.deepEqual(parsed.metadata.sourceReferences.map(ref => ref.range.start.line), [0, 3]);
});

test('the TOC verifier of the selected-source tool accepts TOC0007', () => {
  const content = '[AllowLoad Glue]\nOne.lua\n';
  const calls = emptyGraphCalls(); calls.parseToc.invoked = calls.parseToc.returned = 1;
  const reply = {result: {language: 'toc', parsed: parseToc(content, 'Shared/Shared.toc')}, confirmedApiCalls: calls, failure: null};
  const input = {language: 'toc', content, sourcePath: 'Shared/Shared.toc', addonId: 'A', conditions: [], luaProfile: 'bounded',
    allowShebang: false, xmlPolicy: JSON.parse(fs.readFileSync(new URL('../examples/xml-provider-profile.json', import.meta.url), 'utf8')).policy,
    inlineProfile: JSON.parse(fs.readFileSync(new URL('../examples/xml-inline-lua-profile.json', import.meta.url), 'utf8'))};
  assert.doesNotThrow(() => verifyGraphAnalysisReply(reply, input));
});

test('the luals example skips a listed file that cannot be read and keeps the other names', () => {
  withAddons({
    'MyA/MyA.toc': '## Interface: 11509\n## SavedVariables: MyDB\nMissing.lua\nGone.xml\nCore.lua\n',
    'MyA/Core.lua': 'MyGlobal = 1\n',
  }, top => {
    const run = create([path.join(top, 'MyA')]);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^MyDB = nil$/m);
    assert.match(run.stdout, /^MyGlobal = nil$/m);
    assert.match(run.stderr, /^Skipped MyA\/Missing\.lua: cannot be read \(ENOENT\)$/m);
    assert.match(run.stderr, /^Skipped MyA\/Gone\.xml: cannot be read \(ENOENT\)$/m);
  });
});

test('the luals example reads the only suffixed TOC, or a named one, and refuses to guess between several', () => {
  withAddons({
    'One/One_Mainline.toc': '## Interface: 120100\n## SavedVariables: OneDB\n',
    'Two/Two_Mainline.toc': '## Interface: 120100\n## SavedVariables: RetailDB\n',
    'Two/Two-Vanilla.toc': '## Interface: 11509\n## SavedVariables: EraDB\n',
    'Three/Three.lua': 'x = 1\n',
  }, top => {
    const one = create([path.join(top, 'One')]);
    assert.equal(one.status, 0, one.stderr);
    assert.match(one.stdout, /-- saved-variable, One\/One_Mainline\.toc:2\n---@type any\nOneDB = nil/);

    const several = create([path.join(top, 'Two')]);
    assert.equal(several.status, 2);
    assert.match(several.stderr, /several TOC files \(Two-Vanilla\.toc, Two_Mainline\.toc\)/);
    assert.equal(several.stdout, '');

    const named = create([path.join(top, 'Two', 'Two-Vanilla.toc')]);
    assert.equal(named.status, 0, named.stderr);
    assert.match(named.stdout, /^EraDB = nil$/m);
    assert.doesNotMatch(named.stdout, /RetailDB/);

    const none = create([path.join(top, 'Three')]);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /^No Three\.toc in /m);
  });
});

test('the luals example works on the example AddOn that the README uses', () => {
  const run = create(['examples/ZilverUI']);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^ZUI_DB = nil$/m);
});

test('the luals example refuses AddOns after --out <file>, so none is left out', () => {
  const run = create(['examples/luals-globals/MyAddon', '--out', path.join(os.tmpdir(), 'unused.lua'), 'examples/luals-globals/OtherAddon']);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /^Usage:/);
});
