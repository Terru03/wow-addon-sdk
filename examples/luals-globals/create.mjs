// Prints a Lua Language Server definition file for the global names of one or more AddOns.
// Usage: node examples/luals-globals/create.mjs <AddOn folder or .toc file>... [--out <file>]
// Without --out, the text is printed. Only files listed in each AddOn's .toc file are read.
// For a folder, the script reads <folder name>.toc, or else the only TOC with a client suffix, such as
// <folder name>_Mainline.toc. When there are several, name the .toc file. A listed file that cannot be read is skipped.
// Lines with conditions or path variables, and Include elements in XML, are not followed.
// A TOC line that leads outside the AddOn folder, such as ../Other/File.lua or a link to another folder, is skipped.
import fs from 'node:fs';
import path from 'node:path';
import { parseToc } from '@wow-addon/toc-parser';
import { toGlobalDeclarations } from '@wow-addon/toc-metadata-adapter';
import { analyzeLua } from '@wow-addon/lua-analysis';
import { analyzeXml } from '@wow-addon/xml-analysis';
import { createLuaLsGlobals } from '@wow-addon/luals-globals';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? args[outIndex + 1] : undefined;
const inputs = outIndex >= 0 ? args.slice(0, outIndex) : args;
// --out and its file come last, so that no AddOn after them is silently left out.
if (inputs.length === 0 || (outIndex >= 0 && (!out || outIndex + 2 !== args.length))) {
  console.error('Usage: node examples/luals-globals/create.mjs <AddOn folder or .toc file>... [--out <file>]');
  process.exit(2);
}
function fail(message) {
  console.error(message);
  process.exit(2);
}
/** The AddOn folder and the name of its TOC file. */
function findToc(input) {
  if (/\.toc$/i.test(input) && fs.statSync(input, { throwIfNoEntry: false })?.isFile()) {
    return { folder: path.dirname(input), tocFile: path.basename(input) };
  }
  if (!fs.statSync(input, { throwIfNoEntry: false })?.isDirectory()) fail(`Not an AddOn folder or .toc file: ${input}`);
  const addon = path.basename(path.resolve(input)).toLowerCase();
  const tocs = fs.readdirSync(input, { withFileTypes: true }).filter(entry => entry.isFile() && /\.toc$/i.test(entry.name)).map(entry => entry.name);
  const plain = tocs.find(name => name.toLowerCase() === `${addon}.toc`);
  if (plain) return { folder: input, tocFile: plain };
  const suffixed = tocs.filter(name => ['_', '-'].some(separator => name.toLowerCase().startsWith(addon + separator)));
  if (suffixed.length === 1) return { folder: input, tocFile: suffixed[0] };
  if (suffixed.length === 0) fail(`No ${path.basename(path.resolve(input))}.toc in ${input}`);
  fail(`${input} has several TOC files (${suffixed.sort().join(', ')}). Name the one to use.`);
}

const ui = localName => ({ namespaceUri: 'http://www.blizzard.com/wow/ui/', localName });
const policy = {
  roots: [ui('Ui')], frameElements: ['Frame', 'Button', 'CheckButton', 'EditBox', 'ScrollFrame', 'Slider', 'StatusBar', 'FontString', 'Texture'].map(ui),
  includeElements: [ui('Include')], scriptElements: [ui('Script')], handlerContainers: [], handlerElements: [],
};

// Read every TOC first, so that the AddOns can be handled in load order: dependencies first.
const addons = inputs.map(input => {
  const { folder, tocFile } = findToc(input);
  const addon = path.basename(path.resolve(folder));
  // Messages show paths that start at the AddOn folder, for example MyAddon/Core.lua.
  const resolve = file => path.join(folder, ...file.split(/[\\/]/));
  const read = file => fs.readFileSync(resolve(file), 'utf8');
  const root = fs.realpathSync(folder);
  const outside = file => {
    let real;
    try { real = fs.realpathSync(resolve(file)); } catch { return false; } // A missing file fails when it is read.
    const relative = path.relative(root, real);
    return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  };
  return { addon, read, outside, toc: parseToc(read(tocFile), `${addon}/${tocFile}`) };
});
const ordered = [], placed = new Set();
function place(item, visiting = new Set()) {
  if (placed.has(item.addon) || visiting.has(item.addon)) return;
  visiting.add(item.addon);
  const toc = item.toc.metadata;
  for (const name of [...toc.dependencies, ...toc.optionalDependencies]) {
    const dependency = addons.find(other => other.addon.toLowerCase() === name.toLowerCase());
    if (dependency) place(dependency, visiting);
  }
  placed.add(item.addon); ordered.push(item);
}
addons.forEach(item => place(item));

const declarations = [];
// Templates from earlier XML files, in load order, so that their named children are found.
let templates = [];
for (const { addon, read, outside, toc } of ordered) {
  declarations.push(...toGlobalDeclarations([toc.metadata]));
  for (const entry of toc.metadata.fileEntries) {
    if (entry.conditions.length > 0 || entry.path.includes('[')) continue;
    const label = `${addon}/${entry.path.replace(/\\/g, '/')}`;
    if (outside(entry.path)) {
      console.error(`Skipped ${label}: outside the AddOn folder`);
      continue;
    }
    const isLua = /\.lua$/i.test(entry.path);
    if (!isLua && !/\.xml$/i.test(entry.path)) continue;
    let text;
    try { text = read(entry.path); } catch (error) {
      // A TOC often lists a file that is missing; the other files still give their names.
      console.error(`Skipped ${label}: cannot be read (${error.code ?? error.message})`);
      continue;
    }
    if (isLua) declarations.push(...analyzeLua(text, label, { addonId: addon }).declarations);
    else {
      const result = analyzeXml(text, label, { addonId: addon, policy, templates });
      declarations.push(...result.declarations);
      // A file that could not be analyzed returns no templates; keep the ones found so far.
      if (!result.diagnostics.some(item => item.severity === 'error')) templates = result.templates;
    }
  }
}

const { text, skipped } = createLuaLsGlobals(declarations);
for (const { name, reason, source } of skipped) console.error(`Skipped ${name} (${reason}): ${source.file}:${source.range.start.line + 1}`);
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text);
}
else process.stdout.write(text);
