/** Rules approved in issue #83. Every test uses its own temporary folder. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {checkFileReferences} from '@wow-addon/file-references';
import {parseToc} from '@wow-addon/toc-parser';
import {analyzeXml} from '@wow-addon/xml-analysis';

const windows = process.platform === 'win32';
const source = {file: 'MyAddon.toc', range: {start: {line: 3, column: 0}, end: {line: 3, column: 8}}};
const reference = (value, directories = ['']) => ({path: value, directories, source});

/** Creates empty files below a temporary folder. The AddOn folder is MyAddon. */
async function workspace(files, run) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'wow-sdk-file-references-')), root = path.join(top, 'MyAddon');
  const put = (name, text = '') => {
    const file = path.join(top, name);
    fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, text);
    return file;
  };
  try {
    fs.mkdirSync(root);
    for (const name of files) put(name);
    await run({top, root, put});
  } finally {
    fs.rmSync(top, {recursive: true, force: true});
  }
}
const check = async (root, value, directories) => (await checkFileReferences(root, [reference(value, directories)])).results[0];

test('found, missing and case-mismatch are separate results in the order of the references', () =>
  workspace(['MyAddon/Core.lua', 'MyAddon/Ui/View.xml'], async ({root}) => {
    const report = await checkFileReferences(root, ['Core.lua', 'Nope.lua', 'core.LUA', 'Ui\\View.xml', 'ui/View.xml', 'Nope\\Core.lua'].map(value => reference(value)));
    assert.deepEqual(report.results, [
      {status: 'found', file: 'Core.lua'}, {status: 'missing'}, {status: 'case-mismatch', file: 'Core.lua'},
      {status: 'found', file: 'Ui/View.xml'}, {status: 'case-mismatch', file: 'Ui/View.xml'}, {status: 'missing'},
    ]);
    assert.deepEqual(report.diagnostics, [
      {code: 'FILE0001', severity: 'error', message: 'File not found: Nope.lua', source},
      {code: 'FILE0003', severity: 'warning', message: 'Upper/lower case differs: core.LUA is named Core.lua', source},
      {code: 'FILE0003', severity: 'warning', message: 'Upper/lower case differs: ui/View.xml is named Ui/View.xml', source},
      {code: 'FILE0001', severity: 'error', message: 'File not found: Nope\\Core.lua', source},
    ]);
    assert.deepEqual(await checkFileReferences(root, []), {results: [], diagnostics: []});
  }));

test('a file or folder without read access is unreadable, not missing', {skip: !windows && process.getuid() === 0 && 'root can read every file'}, () =>
  workspace(['MyAddon/Denied.lua', 'MyAddon/Closed/Core.lua'], async ({root}) => {
    const targets = [path.join(root, 'Denied.lua'), path.join(root, 'Closed')];
    const everyone = '*S-1-1-0';
    for (const target of targets) {
      if (windows) execFileSync('icacls', [target, '/deny', `${everyone}:(RD)`], {stdio: 'ignore'}); else fs.chmodSync(target, 0);
    }
    try {
      const report = await checkFileReferences(root, [reference('Denied.lua'), reference('Closed\\Core.lua')]);
      assert.deepEqual(report.results, [{status: 'unreadable'}, {status: 'unreadable'}]);
      assert.deepEqual(report.diagnostics.map(({code, severity, message}) => [code, severity, message]), [
        ['FILE0002', 'error', 'File cannot be read: Denied.lua'], ['FILE0002', 'error', 'File cannot be read: Closed\\Core.lua'],
      ]);
    } finally {
      for (const target of targets) {
        if (windows) execFileSync('icacls', [target, '/remove:d', everyone], {stdio: 'ignore'}); else fs.chmodSync(target, 0o700);
      }
    }
  }));

test('folders are tried in order and the next one only when the file is missing', () =>
  workspace(['MyAddon/Ui/Both.lua', 'MyAddon/Both.lua', 'MyAddon/RootOnly.lua', 'MyAddon/Ui/Folder/x.lua', 'MyAddon/Folder'], async ({root}) => {
    assert.deepEqual(await check(root, 'Both.lua', ['Ui', '']), {status: 'found', file: 'Ui/Both.lua'});
    assert.deepEqual(await check(root, 'Both.lua', ['', 'Ui']), {status: 'found', file: 'Both.lua'});
    assert.deepEqual(await check(root, 'RootOnly.lua', ['Ui', '']), {status: 'found', file: 'RootOnly.lua'});
    assert.deepEqual(await check(root, 'RootOnly.lua', ['Ui']), {status: 'missing'});
    // A case difference in the first folder wins over an exact name in the next.
    fs.writeFileSync(path.join(root, 'both2.lua'), ''); fs.writeFileSync(path.join(root, 'Ui', 'Both2.lua'), '');
    assert.deepEqual(await check(root, 'both2.lua', ['Ui', '']), {status: 'case-mismatch', file: 'Ui/Both2.lua'});
    assert.deepEqual(await check(root, 'Folder', ['Ui', '']), {status: 'rejected', reason: 'wrong-type'});
    // `.` is what path.dirname gives for a file in the root.
    assert.deepEqual(await check(root, 'Both.lua', ['.']), {status: 'found', file: 'Both.lua'});
  }));

test('a path cannot leave the root, but .. works inside it', () =>
  workspace(['Secret.lua', 'MyAddon2/Core.lua', 'MyAddon/Core.lua', 'MyAddon/Ui/View.xml'], async ({top, root}) => {
    const outside = {status: 'rejected', reason: 'outside-root'}, invalid = {status: 'rejected', reason: 'invalid-path'};
    assert.deepEqual(await check(root, '..\\Core.lua', ['Ui']), {status: 'found', file: 'Core.lua'});
    for (const [value, directories] of [['..\\Secret.lua'], ['../Secret.lua'], ['..\\..\\Secret.lua', ['Ui']], ['Ui\\..\\..\\Secret.lua'],
      ['..\\MyAddon2\\Core.lua'], ['..\\MyAddon\\Core.lua'], ['Secret.lua', ['..']]]) {
      assert.deepEqual(await check(root, value, directories), outside, value);
    }
    for (const value of [path.join(top, 'Secret.lua'), 'C:\\Secret.lua', 'C:Secret.lua', '\\\\server\\share\\x.lua', '/etc/passwd', '\\Core.lua',
      'Core.lua::$DATA', 'Core.lua.', 'Core.lua ', 'Ui.\\View.xml', 'Core?.lua', 'Core.lua\0', 'Ui\\', '']) {
      assert.deepEqual(await check(root, value), invalid, JSON.stringify(value));
    }
    // The file is missing next to the XML file. That the second folder leads outside does not change the answer.
    assert.deepEqual(await check(root, '..\\Nope.lua', ['Ui', '']), {status: 'missing'});
    // References between AddOns work when the caller selects the folder above.
    assert.deepEqual(await check(top, '..\\MyAddon2\\Core.lua', ['MyAddon']), {status: 'found', file: 'MyAddon2/Core.lua'});
    const {diagnostics} = await checkFileReferences(root, [reference('..\\Secret.lua')]);
    assert.deepEqual(diagnostics, [{code: 'FILE0004', severity: 'warning', message: 'File not checked (outside-root): ..\\Secret.lua', source}]);
  }));

test('links below the root are not followed, and the root itself may be a link', () =>
  workspace(['Elsewhere/Linked.lua', 'MyAddon/Core.lua'], async ({top, root}) => {
    fs.symlinkSync(path.join(top, 'Elsewhere'), path.join(root, 'Link'), 'junction');
    fs.symlinkSync(root, path.join(top, 'RootLink'), 'junction');
    assert.deepEqual(await check(root, 'Link\\Linked.lua'), {status: 'rejected', reason: 'link'});
    assert.deepEqual(await check(root, 'Link\\..\\Core.lua'), {status: 'found', file: 'Core.lua'});
    assert.deepEqual(await check(path.join(top, 'RootLink'), 'Core.lua'), {status: 'found', file: 'Core.lua'});
    if (!windows) {
      fs.symlinkSync(path.join(top, 'Elsewhere', 'Linked.lua'), path.join(root, 'File.lua'));
      assert.deepEqual(await check(root, 'File.lua'), {status: 'rejected', reason: 'link'});
    }
  }));

test('a folder or file that is replaced with a link during the check is reported as a link', async () => {
  const original = fsPromises.open;
  // Replaces the target after the folders are listed and right before the file is opened.
  const checkWhileReplacing = async (root, target, link) => {
    fsPromises.open = async (...args) => {
      fs.renameSync(path.join(root, target), path.join(root, `${target}.old`));
      fs.symlinkSync(link, path.join(root, target), 'junction');
      return original(...args);
    };
    syncBuiltinESMExports();
    try { return await check(root, 'Ui\\Core.lua'); } finally { fsPromises.open = original; syncBuiltinESMExports(); }
  };
  const files = ['Elsewhere/Core.lua', 'MyAddon/Ui/Core.lua'], link = {status: 'rejected', reason: 'link'};
  await workspace(files, async ({top, root}) => assert.deepEqual(await checkWhileReplacing(root, 'Ui', path.join(top, 'Elsewhere')), link));
  // Windows needs extra rights to create a link to a file.
  if (!windows) await workspace(files, async ({top, root}) =>
    assert.deepEqual(await checkWhileReplacing(root, 'Ui/Core.lua', path.join(top, 'Elsewhere/Core.lua')), link));
});

test('names that Windows reserves for devices are invalid on every system', () => workspace(['MyAddon/Console.lua', 'MyAddon/Com10.lua'], async ({root}) => {
  for (const value of ['NUL', 'nul.lua', 'CON.xml', 'Aux\\Core.lua', 'Ui\\prn.tar.lua', 'COM1.lua', 'lpt9', 'COM¹.lua', 'NUL .lua', 'CONIN$', 'conout$.lua']) {
    assert.deepEqual(await check(root, value), {status: 'rejected', reason: 'invalid-path'}, value);
  }
  for (const file of ['Console.lua', 'Com10.lua']) assert.deepEqual(await check(root, file), {status: 'found', file});
}));

test('folders, files used as folders, variables and letters outside A-Z', () =>
  workspace(['MyAddon/Core.lua', 'MyAddon/Ui/View.xml', 'MyAddon/Ærø.lua', 'MyAddon/[Odd]/Core.lua'], async ({root}) => {
    assert.deepEqual(await check(root, 'Ui'), {status: 'rejected', reason: 'wrong-type'});
    assert.deepEqual(await check(root, '.'), {status: 'rejected', reason: 'wrong-type'});
    assert.deepEqual(await check(root, 'Core.lua\\View.xml'), {status: 'missing'});
    assert.deepEqual(await check(root, 'Locales\\[TextLocale].lua'), {status: 'rejected', reason: 'variable'});
    assert.deepEqual(await check(root, 'Core.lua', ['[Odd]']), {status: 'found', file: '[Odd]/Core.lua'});
    assert.deepEqual(await check(root, 'Ærø.LUA'), {status: 'case-mismatch', file: 'Ærø.lua'});
    assert.deepEqual(await check(root, 'ærø.lua'), {status: 'case-mismatch', file: 'Ærø.lua'});
  }));

test('two names that differ only in case are ambiguous', async t => workspace(['MyAddon/Core.lua', 'MyAddon/core.lua'], async ({root}) => {
  if (fs.readdirSync(root).length !== 2) return t.skip('this file system does not distinguish upper and lower case');
  for (const value of ['Core.lua', 'core.lua', 'CORE.lua']) assert.deepEqual(await check(root, value), {status: 'rejected', reason: 'ambiguous'});
}));

test('wrong arguments and an unusable root reject the promise', () => workspace(['MyAddon/Core.lua'], async ({root}) => {
  await assert.rejects(checkFileReferences(path.join(root, 'Nope'), []), {code: 'ENOENT'});
  await assert.rejects(checkFileReferences(path.join(root, 'Core.lua'), []), {code: 'ENOTDIR'});
  await assert.rejects(checkFileReferences('', []), TypeError);
  for (const bad of [{...reference('Core.lua'), path: 1}, reference('Core.lua', []), reference('Core.lua', 'Ui'), reference('Core.lua', [1]),
    reference('Core.lua', ['C:\\Games']), reference('Core.lua', ['/Ui']), {path: 'Core.lua', directories: ['']}]) {
    await assert.rejects(checkFileReferences(root, [bad]), TypeError);
  }
}));

test('the report does not share or reread caller objects', () => workspace(['MyAddon/Core.lua'], async ({root}) => {
  const input = {path: 'Nope.lua', directories: [''], source: structuredClone(source)};
  const pending = checkFileReferences(root, [input]);
  input.path = 'Core.lua'; input.directories[0] = '..'; input.source.range.start.line = 99;
  const report = await pending;
  assert.deepEqual(report.results, [{status: 'missing'}]);
  assert.deepEqual(report.diagnostics[0].source, source);
  assert.equal(fs.readFileSync(path.join(root, 'Core.lua'), 'utf8'), '');
}));

test('references from the TOC parser and XML analysis keep their source positions', () => workspace(['MyAddon/Core.lua', 'MyAddon/Ui/Button.lua'], async ({root}) => {
  const toc = parseToc('## Interface: 11509\nCore.lua\nUi\\View.xml\n', 'MyAddon.toc');
  const first = await checkFileReferences(root, toc.metadata.fileEntries.map(entry => ({path: entry.path, directories: [''], source: entry.source})));
  assert.deepEqual(first.results.map(result => result.status), ['found', 'missing']);
  assert.equal(first.diagnostics[0].source.range.start.line, 2);
  const name = localName => ({namespaceUri: null, localName});
  const xml = analyzeXml('<Ui>\n<Script file="button.lua"/>\n<Script file="A&amp;B.lua"/></Ui>', 'Ui/View.xml', {addonId: 'MyAddon', policy: {
    roots: [name('Ui')], frameElements: [], includeElements: [name('Include')], scriptElements: [name('Script')], handlerContainers: [], handlerElements: []}});
  const second = await checkFileReferences(root, xml.references.map(({target}) => ({path: target.value, directories: ['Ui', ''], source: target.source})));
  assert.deepEqual(second.results, [{status: 'case-mismatch', file: 'Ui/Button.lua'}, {status: 'missing'}]);
  assert.equal(second.diagnostics[1].message, 'File not found: A&B.lua');
  assert.deepEqual(second.diagnostics[1].source, xml.references[1].target.source);
}));
