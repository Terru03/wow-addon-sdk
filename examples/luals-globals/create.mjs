// Prints a Lua Language Server definition file for the global names of one or more AddOns.
// Usage: node examples/luals-globals/create.mjs <AddOn folder>... [--out <file>]
// Without --out, the text is printed. Only files listed in each AddOn's .toc file are read.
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
const folders = outIndex >= 0 ? args.slice(0, outIndex) : args;
if (folders.length === 0 || (outIndex >= 0 && !out)) {
  console.error('Usage: node examples/luals-globals/create.mjs <AddOn folder>... [--out <file>]');
  process.exit(2);
}

const ui = localName => ({ namespaceUri: 'http://www.blizzard.com/wow/ui/', localName });
const policy = {
  roots: [ui('Ui')], frameElements: ['Frame', 'Button', 'CheckButton', 'EditBox', 'ScrollFrame', 'Slider', 'StatusBar', 'FontString', 'Texture'].map(ui),
  includeElements: [ui('Include')], scriptElements: [ui('Script')], handlerContainers: [], handlerElements: [],
};

// Read every TOC first, so that the AddOns can be handled in load order: dependencies first.
const addons = folders.map(folder => {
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
  return { addon, read, outside, toc: parseToc(read(`${addon}.toc`), `${addon}/${addon}.toc`) };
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
    if (/\.lua$/i.test(entry.path)) declarations.push(...analyzeLua(read(entry.path), label, { addonId: addon }).declarations);
    else if (/\.xml$/i.test(entry.path)) {
      const result = analyzeXml(read(entry.path), label, { addonId: addon, policy, templates });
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
