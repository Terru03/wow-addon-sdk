# WoW AddOn SDK

**English** · [Dansk](README.da.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**WoW AddOn SDK reads the files of a World of Warcraft AddOn and tells you what is in them and where the mistakes are.** It does this without starting the game and without running the AddOn.

It is a set of building blocks for programmers, written in TypeScript. It is not an AddOn, and you do not install it in the game.

> **Status:** version 1.1.0. The functions of eight packages are stable: they change only as the [API policy](docs/API-POLICY.md#rules-for-public-exports) allows. `file-references`, `luals-globals` and `game-api-names` are still in beta and may change. It is not published on npm, so you download it from GitHub.

**On this page:** [What is it?](#what-is-it) · [Is it for me?](#is-it-for-me) · [Try it](#try-it-in-5-minutes) · [Check your own AddOn](#check-your-own-addon) · [Use it in code](#use-it-in-your-own-code) · [What it does not do](#what-it-does-not-do) · [Problems](#common-problems) · [Word list](#word-list)

## What is it?

An **AddOn** is a small extension that changes how World of Warcraft looks or works. It is a folder of text files, mainly of three kinds:

| File | What it is for | Example |
| --- | --- | --- |
| `.toc` | The table of contents: the AddOn's name, the game version it is made for, and which files to load | `## Title: My AddOn` |
| `.lua` | The program code, written in the language Lua | `MyAddonDB = {}` |
| `.xml` | Descriptions of windows, buttons and other things on the screen | `<Frame name="MyFrame"/>` |

One forgotten character in one of these files can stop part of an AddOn from working. The SDK finds that kind of mistake by reading the text.

**For example**, the third line of this `.toc` file is missing a colon after `SavedVariables`:

```text
## Interface: 11509
## Title: My AddOn
## SavedVariables MyAddonDB
Core.lua
```

The SDK reports the problem and its position:

```text
MyAddon/MyAddon.toc:3 error TOC0001: Missing colon after TOC field SavedVariables
```

### What exactly does it do?

You give the SDK the text of a file. It gives you back:

- **The contents as data.** For a `.toc` file, that includes the game versions, the files to load and the names of the saved settings.
- **The global names.** These are names in the Lua code that every AddOn in the game can see. Two AddOns that use the same name can break each other.
- **A list of problems.** Each has a code, such as `TOC0001`, a short message, and the exact place in the file.

Most of the SDK packages only read the text you give them. One optional package, `file-references`, looks in a folder you choose. None of them change your files, run the AddOn's code or connect to the game.

## Is it for me?

| You want to… | Does it fit? |
| --- | --- |
| Play with AddOns | No. There is nothing here to install in the game. |
| Write an AddOn and get help while you type | Try the VS Code extension [Zilvereyes WoW TOC](https://github.com/Zilvereyes/vscode-wow-addon-toc), which uses this SDK. |
| Check the files of an AddOn from the command line | Yes. See [Check your own AddOn](#check-your-own-addon). |
| Build an editor extension, a checker or another tool for AddOns | Yes. This is what the SDK is made for. |

## Try it in 5 minutes

You do not need World of Warcraft for this.

**1. Install Node.js.** Node.js is the program that runs the SDK. Download version 22 or newer from [nodejs.org](https://nodejs.org/). The tool `npm`, used below, comes with it.

**2. Download the SDK.** On the [GitHub page](https://github.com/Zilvereyes/wow-addon-sdk), choose **Code → Download ZIP** and unpack the file. If you use Git, you can run this instead:

```powershell
git clone https://github.com/Zilvereyes/wow-addon-sdk.git
```

**3. Open a terminal in the folder.** A terminal is a window where you type commands. On Windows 11, right-click inside the folder that contains `package.json` and choose **Open in Terminal**.

**4. Prepare the SDK.** Run these two commands one at a time. The first downloads the parts the SDK needs. The second builds it.

```powershell
npm ci --ignore-scripts --no-audit --no-fund
```

```powershell
npm run build
```

**5. Read the example AddOn:**

```powershell
node examples/inspect-toc.mjs examples/ZilverUI/ZilverUI_Mainline.toc
```

The result starts like this:

```json
{
  "name": "ZilverUI",
  "client": "retail",
  "family": "mainline",
  "interfaceVersions": [
    "120100",
    "120105"
  ],
```

This says that the AddOn is called ZilverUI and is made for the current main version of the game, known as Retail. Further down, `files` lists the files it loads, and `"diagnostics": []` at the end means that no problems were found.

## Check your own AddOn

Do steps 1–4 above first. Replace the paths in the examples with your own, and keep the quotation marks, because the path usually contains spaces.

### One `.toc` file

```powershell
node examples/inspect-toc.mjs "C:\Program Files (x86)\World of Warcraft\_classic_era_\Interface\AddOns\MyAddon\MyAddon.toc"
```

Look at `diagnostics` at the end of the result. If it is empty, no problems were found. Otherwise, each problem has a `message` and a position. **Positions count from 0**, so `"line": 2` is the third line in the file.

### A whole AddOns folder

```powershell
node scripts/inspect-addon-corpus.mjs "C:\Program Files (x86)\World of Warcraft\_classic_era_\Interface\AddOns" --lua-analysis --xml-analysis --include-large-files --list-problems
```

This looks for every `.toc`, `.lua` and `.xml` file in the folder and changes nothing. A big folder can take a few minutes.

`--include-large-files` also checks large files, and Lua files saved in an older text format than UTF-8. The largest files can use up to about 2 GB of memory. Without the option, the check uses less memory but skips those files. Files above 32 MiB are still skipped.

Look at `problems` at the end of the result. It lists the files with errors and the files that could not be fully checked:

```text
MyAddon/Core.lua:2 error LUA0002: Invalid syntax under the Lua 5.1 profile.
MyAddon/BigData.lua not fully checked: oversized-lua
```

The number after the file name is the line, **counted from 1** here. `LUA0003` means that a file is too large or complex for the check, not that it contains a mistake. Warnings are only counted, not listed.

The rest of the result is totals:

| In the result | Meaning |
| --- | --- |
| `files` | How many files of each kind were found |
| `parsed` | How many of them were checked, including files with mistakes |
| `diagnosticsByCode` | How many times each problem code occurred; there is one list for each file type |
| `status` | `passed`: everything was checked and no errors were found. `incomplete`: something could not be fully checked. `failed`: the check found errors it counts as failures. |
| `failures` | Why the status is not `passed` |
| `omittedProblems` | How many problems were left out of the list, which stops at 1,000 |

`incomplete` and `failed` do not mean that the SDK is broken. They are common for a big folder, because published AddOns can contain mistakes, very large files or code that cannot be fully understood without running it. See [local AddOn testing](docs/LOCAL-CORPUS-TESTING.md) for all options.

The list shows which AddOns you have. Leave out `--list-problems` if you want to share the result without file names.

## Use it in your own code

This part is for people who know a little JavaScript. The easiest way to experiment is inside the SDK folder. Do steps 1–4 above first, so that the SDK is built; the examples below do not work before that.

Create a file named `my-first-check.mjs` next to `package.json`:

```javascript
import { parseToc } from '@wow-addon/toc-parser';
import { analyzeLua } from '@wow-addon/lua-analysis';
import { parseXml } from '@wow-addon/xml-parser';

// Each text below contains one mistake.
const tocText = '## Interface: 11509\n## Title: My AddOn\n## SavedVariables MyAddonDB\nCore.lua\n';
const luaText = 'MyAddonDB = {}\nlocal x = = 5\n';
const xmlText = '<Ui><Frame name="MyFrame"></Ui>';

// The second value is the file name to show in messages. No file is opened.
const toc = parseToc(tocText, 'MyAddon/MyAddon.toc');
const lua = analyzeLua(luaText, 'MyAddon/Core.lua', { addonId: 'MyAddon' });
const xml = parseXml(xmlText, 'MyAddon/Frame.xml');

console.log('Files to load:', toc.metadata.files);

for (const problem of [...toc.diagnostics, ...lua.diagnostics, ...xml.diagnostics]) {
  const line = problem.source.range.start.line + 1; // Lines count from 0.
  console.log(`${problem.source.file}:${line} ${problem.severity} ${problem.code}: ${problem.message}`);
}
```

Run it:

```powershell
node my-first-check.mjs
```

It prints:

```text
Files to load: [ 'Core.lua' ]
MyAddon/MyAddon.toc:3 error TOC0001: Missing colon after TOC field SavedVariables
MyAddon/Core.lua:2 error LUA0002: Invalid syntax under the Lua 5.1 profile.
MyAddon/Frame.xml:1 error XML0002: Invalid XML syntax or namespace constraints.
```

[Diagnostic codes](docs/DIAGNOSTIC-CODES.md) explains every code.

### Find missing files

`checkFileReferences` looks in a folder and tells you which of the listed files are missing, cannot be opened, or are written with different upper and lower case. Windows ignores such a difference, but other systems may not.

This package is still in beta, so its functions may change in a minor version.

```javascript
import { readFile } from 'node:fs/promises';
import { parseToc } from '@wow-addon/toc-parser';
import { checkFileReferences } from '@wow-addon/file-references';

const folder = 'examples/ZilverUI';
const toc = parseToc(await readFile(`${folder}/ZilverUI_Mainline.toc`, 'utf8'), 'ZilverUI_Mainline.toc');

// '' means the AddOn folder itself. Paths in a .toc file start there.
const references = toc.metadata.fileEntries.map(({ path, source }) => ({ path, source, directories: [''] }));
const { diagnostics } = await checkFileReferences(folder, references);

for (const problem of diagnostics) {
  const line = problem.source.range.start.line + 1;
  console.log(`${problem.source.file}:${line} ${problem.severity} ${problem.code}: ${problem.message}`);
}
```

The example AddOn contains only its `.toc` file, so the check reports:

```text
ZilverUI_Mainline.toc:11 error FILE0001: File not found: Core.lua
ZilverUI_Mainline.toc:12 error FILE0001: File not found: Modules\Chat.lua
ZilverUI_Mainline.toc:13 warning FILE0004: File not checked (variable): [Family]\Core_Family.lua
ZilverUI_Mainline.toc:14 warning FILE0004: File not checked (variable): Localization\[TextLocale].lua
```

The last two paths contain a variable in square brackets, which the game replaces. Fill it in yourself before the check, because the answer depends on the game version and language.

For a file mentioned in an XML file, list the folders to try in order, for example `['Ui', '']` for `Ui/View.xml`. This is the [order seen in Classic Era](docs/TOC-SELECTION-CLIENT-PROBE.md).

### Help Lua Language Server know your names

[Lua Language Server](https://luals.github.io/) gives help and warnings while you write Lua, for example in VS Code. It reads your Lua code, but not your `.toc` and `.xml` files, and not AddOns outside your folder. It therefore reports some names as `undefined global` although they exist:

- SavedVariables that your code only reads
- frames named in XML
- names from other AddOns, for example the ones yours depends on

`createLuaLsGlobals` writes a small file that lists these names. The example script reads the AddOns you name and prints the file:

```powershell
node examples/luals-globals/create.mjs examples/luals-globals/MyAddon examples/luals-globals/OtherAddon
```

The result starts like this:

```lua
---@meta
-- Generated by @wow-addon/luals-globals. Do not edit.

-- saved-variable, MyAddon/MyAddon.toc:4
---@type any
MyAddonDB = nil

-- frame, MyAddon/Frame.xml:2
---@type any
MyAddonFrame = nil
```

To use it for your own AddOn, name your AddOn first, then the AddOns it depends on. `--out` and its file come last and save the file. Save it anywhere inside your AddOn's folder; Lua Language Server finds it without a change to your settings.

For a folder, the script reads `MyAddon.toc`, or else the only TOC with a client suffix, such as `MyAddon_Mainline.toc`. If the folder has several, name the `.toc` file instead of the folder, for example `"C:\Path\To\MyAddon\MyAddon_Vanilla.toc"`.

```powershell
node examples/luals-globals/create.mjs "C:\Path\To\MyAddon" "C:\Path\To\OtherAddon" --out "C:\Path\To\MyAddon\Generated\AddOnGlobals.lua"
```

The script reads only the files listed in each `.toc` file, and skips a listed file that is outside the AddOn's folder, such as `../Other/File.lua`, or that cannot be read, such as a missing file. It names each skipped file. Names that apply only to some game versions are left out. Frame names that start with `$parent` are worked out by the rules seen in the game. Templates are passed on in load order, with each AddOn's dependencies first. This package is also still in beta.

### Names that the game provides

The SDK does not include a list of the game's own functions, such as `CreateFrame`. No list that we could find may be copied freely. You can collect the names from your own game instead:

1. Copy the folder `examples/game-api-names/SDKGameApiDump` into the game's `Interface/AddOns` folder. Close the game first.
2. Start the game with only this AddOn enabled, and log in. Then log out, or type `/reload`.
3. Turn the saved file into JSON:

```powershell
node examples/game-api-names/convert.mjs "C:\Path\To\WTF\Account\MyAccount\SavedVariables\SDKGameApiDump.lua" --out game-api.json
```

`readGameApiNames` reads the JSON file again, and `toGameApiDeclarations` gives the names to the global registry with the kind `game-api`. Each name records the game version and build it came from. The file describes only that build, so collect it again after a patch. Keep the file to yourself. Read more in [the example's guide](examples/game-api-names/README.md). This package is also still in beta.

### Install it in your own project

The packages are not on npm, so you install them from files:

1. Open the [v1.1.0 release](https://github.com/Zilvereyes/wow-addon-sdk/releases/tag/v1.1.0) and download all eleven `.tgz` files.
2. Put them in a folder named `sdk-packages` inside your project, next to your `package.json`. Keep the folder, because npm uses the files again later.
3. Open a terminal in your project and install them all at once. They need each other, so one file alone does not work.

In PowerShell:

```powershell
npm install (Get-ChildItem sdk-packages/*.tgz).FullName
```

On macOS or Linux:

```bash
npm install ./sdk-packages/*.tgz
```

If you used an earlier version, read [what changed from 0.8 to 1.0](docs/MIGRATION-v0.8-to-v1.0.md). Coming from 0.7 or earlier, first read [what changed from 0.7 to 0.8](docs/MIGRATION-v0.7-to-v0.8.md).

### The packages

The SDK is split into eleven packages, so a tool can use only what it needs. `file-references`, `luals-globals` and `game-api-names` are still in beta.

| Package | What it does | Main functions |
| --- | --- | --- |
| `@wow-addon/toc-parser` | Reads `.toc` files | `parseToc` |
| `@wow-addon/lua-analysis` | Checks Lua 5.1 code and finds global names | `analyzeLua` |
| `@wow-addon/xml-parser` | Reads XML files | `parseXml` |
| `@wow-addon/xml-analysis` | Finds frames, file references and embedded Lua code in XML | `analyzeXml`, `mapXmlValueRanges` |
| `@wow-addon/file-references` | Finds missing files and wrong upper/lower case in paths | `checkFileReferences` |
| `@wow-addon/luals-globals` | Writes the global names of AddOns in a file for Lua Language Server | `createLuaLsGlobals` |
| `@wow-addon/game-api-names` | Reads the names that the game provides, collected from your own game | `parseGameApiDump`, `readGameApiNames`, `toGameApiDeclarations` |
| `@wow-addon/global-registry` | Collects global names and finds conflicts | `buildGlobalRegistry`, `listGlobals` |
| `@wow-addon/toc-metadata-adapter` | Turns saved settings from `.toc` files into global names, and works out which apply to a game version using rules you supply | `toGlobalDeclarations`, `buildTocGlobalRegistry`, `selectTocVariant`, `evaluateGlobalConditions`, `resolveGlobalRegistry` |
| `@wow-addon/addon-metadata` | Shared data types that describe an AddOn | Mostly types |
| `@wow-addon/diagnostics` | Shared data types for problems and positions | Types only |

None of them depend on a particular editor. Positions are zero-based UTF-16 offsets, and the end of a range is exclusive. This matches how JavaScript strings and VS Code count.

## What it does not do

- **It does not prove that an AddOn works in the game.** It finds mistakes in how files are written, not mistakes in what the code does.
- **It does not fix or change your files.**
- **It does not know every rule the game uses.** When the answer depends on the game version, you supply the rules. If the SDK cannot know something, it reports it as unknown instead of guessing.
- **The packages do not read files from disk or follow references between them.** Your own tool does that. `file-references` only checks that the files you list exist and can be opened. This repository has test scripts that do it for whole AddOns folders.
- **It does not interpret everything in XML.** It works out frame names that use `$parent` and the frames that templates create, but not Blizzard's own templates, and not names that depend on cases the [game test](docs/PARENT-NAMES-CLIENT-PROBE.md) did not cover.
- **It does not contain Blizzard's code, images or other game files.**

## Common problems

| What you see | What to do |
| --- | --- |
| `node` or `npm` is not recognized | Install Node.js, then close the terminal and open a new one. |
| PowerShell says that running scripts is disabled | Type `npm.cmd` instead of `npm`. |
| `npm` cannot find `package.json` | The terminal is in the wrong folder. Open it in the folder that contains `package.json`. |
| `Cannot find package` or `Cannot find module` | Run both commands in step 4 again. |
| `unreadable-root` | The path to the AddOns folder is wrong. Check it, and keep the quotation marks. |

Still stuck? [Open an issue](https://github.com/Zilvereyes/wow-addon-sdk/issues) with the command you ran and the message you got. Remove private information, such as your user name in paths, first.

## Word list

| Word | Meaning |
| --- | --- |
| SDK | Software development kit: ready-made parts that programmers use to build their own tools |
| Package | One of those parts |
| Parse | Read text and turn it into data that a program can use |
| Diagnostic | A problem found in a file, with a code, a message and a position |
| Global name | A name in Lua that all AddOns in the game can see |
| Saved variable | A setting that the game stores for an AddOn between sessions |
| Frame | A window, button or other element on the game screen |
| Corpus | A large collection of real files used for testing; here, a folder of AddOns |

## For contributors

Run these before opening a pull request:

```powershell
npm run check:all
```

```powershell
npm run api:extractor
```

```powershell
npm run check:packages
```

`check:all` builds the project, runs the tests, and checks the architecture, dependencies and public API. GitHub runs the same checks with Node.js 22 and 24 on Ubuntu and Windows.

| Read more | About |
| --- | --- |
| [Contributing](CONTRIBUTING.md) | Rules for changes |
| [Architecture](docs/ARCHITECTURE.md) | How the packages may depend on each other |
| [API policy](docs/API-POLICY.md) | When a change needs a new version |
| [Changelog](CHANGELOG.md) | What has changed |
| [Version history and roadmap](docs/VERSION-HISTORY.md) | What each version added, with links to designs and migration guides |
| [Editor integration](docs/EDITOR-CONSUMERS.md) | How the VS Code extension uses the SDK |
| [Test on installed AddOns](docs/STAGE-7-ACCEPTANCE.md) | Results from a real Classic Era installation, with known deviations |

## License

The source code is free to use under the [MIT License](LICENSE). See also [licensing and third-party content](docs/LICENSING-AND-THIRD-PARTY.md). The root `package.json` is marked `"private": true` only to prevent publishing the whole repository to npm by accident.

*World of Warcraft* and related names are trademarks of Blizzard Entertainment. This independent community project is not affiliated with, endorsed by, or sponsored by Blizzard Entertainment.
