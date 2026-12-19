# Changelog

Changes are recorded by release. From 1.0.0, version numbers follow the [API policy](docs/API-POLICY.md#rules-for-public-exports).

## [Unreleased]

### `@wow-addon/global-registry`

- Static registries now skip `SV0001` for conflicting SavedVariable scopes under different inline conditions (#119). An unguarded declaration or matching conditions still trigger the warning. The resolver still reports clashes between declarations known to be active together. See [diagnostic codes](docs/DIAGNOSTIC-CODES.md).

## [1.2.0] - 2026-12-14

This version has the fixes from the harness review of 2026-12-14. No exports or types change. `parseToc` has a new diagnostic code, `TOC0007`, so this is a minor version.

### `@wow-addon/toc-parser`

- A TOC line that holds only conditions, such as `[AllowLoad Glue]`, is no longer a file entry. Before, it added an empty path to `files` and `fileEntries` with no diagnostic, and `checkFileReferences` then reported a blank name. The line is now an `invalid` entry with the new warning `TOC0007` (File entry has no path). A file line with conditions and a path, such as `Core.lua [AllowLoad Game]`, is unchanged.

### Example and tooling

- `examples/luals-globals/create.mjs`:
  - skips a listed `.lua` or `.xml` file that cannot be read, such as a missing file, names it on stderr and keeps the other names. Before, it stopped with an unhandled `ENOENT` and printed nothing.
  - accepts a `.toc` file as well as a folder. For a folder without `<folder name>.toc`, it reads the only TOC with a client suffix, such as `ZilverUI_Mainline.toc`, and exits with 2 when there are several. Before, an AddOn with only suffixed TOCs, such as the repository's ZilverUI example, stopped with `ENOENT`.
  - exits with 2 when an AddOn follows `--out <file>`. Before, that AddOn was left out without a message.
- The TOC checks of the corpus tool and of the selected-source tool accept `TOC0007`.

## [1.1.0] - 2026-12-14

The TOC parser reads two more kinds of client-specific TOC file names, and this version has the fixes from the code review of 2026-12-13. No exports or types change. The same TOC file can give more facts than in 1.0.0, so this is a minor version. See the migration notes for [the hyphen](docs/MIGRATION-TOC-HYPHEN-SUFFIX.md) and [the Forever and Camelot suffixes](docs/MIGRATION-TOC-FOREVER-SUFFIX.md).

### A hyphen before the TOC client suffix (issue #108; `@wow-addon/toc-parser`, `@wow-addon/toc-metadata-adapter`)

- `parseToc` reads a client suffix after a hyphen, as in `Name-Vanilla.toc`, like one after an underscore. Such a file now gets the same `name`, `client`, `clientFamily` and `tocSuffix` as `Name_Vanilla.toc`. Before, it got its whole file name as `name` and no client.
- `selectTocVariant` treats `Base-Suffix.toc` as a variant of `Base`. When `Base_Suffix.toc` and `Base-Suffix.toc` share the best priority, the result is `ambiguous`.
- This follows the client: a Classic Era client loads AddOns whose only TOC files use the hyphen. The same file can give more facts than before, so this needs a minor version. See the [migration note](docs/MIGRATION-TOC-HYPHEN-SUFFIX.md).
- `parseToc` now has a documentation comment, which the API report shows.

### The Forever and Camelot TOC client suffixes (issue #110; `@wow-addon/toc-parser`, `@wow-addon/toc-metadata-adapter`)

- `parseToc` reads `Name_Forever.toc` and `Name_Camelot.toc` as client-specific TOCs, with client family `mainline` and `tocSuffix` `Forever` or `Camelot`. The client stays `unknown`, because Forever is its own client and `WoWClient` has no value for it. Before, such a file got its whole file name as `name` and no family.
- `selectTocVariant` treats these files as variants of the AddOn.
- The same file can give more facts than before, so this needs a minor version. See the [migration note](docs/MIGRATION-TOC-FOREVER-SUFFIX.md).

### Fixes from the code review of 2026-12-13

- `resolveGlobalRegistry` (`@wow-addon/toc-metadata-adapter`) accepts provider declarations of kind `game-api`, such as those from `toGameApiDeclarations`. Before, the AddOn group failed with `RESOLVE0003`.
- `analyzeLua` (`@wow-addon/lua-analysis`) no longer counts comments toward the node limit. Before, a file with many comment lines could fail with `LUA0003`.
- `analyzeXml` (`@wow-addon/xml-analysis`) declares a frame inside a template only for the frames that inherit the template, and a child with a fixed name only once, as the client creates one global ([client evidence](docs/PARENT-NAMES-CLIENT-PROBE.md)). Before, it was declared where the template was defined, even when no frame used it, and again for every inheriting frame.
- `parseToc` (`@wow-addon/toc-parser`):
  - gives `TOC0004` only when the value has text. `## SavedVariables: ` with only a space is no longer a warning.
  - gives `TOC0002` for a repeated SavedVariables name only when one of the declarations has no condition, or both have the same conditions. Declarations under different conditions, such as one game type each, are no longer a warning. The values of a condition are compared as a set, so `[AllowLoadGameType classic,mainline]` and `[AllowLoadGameType mainline,classic]` are the same conditions.
  - counts the 1024-character line limit in UTF-8 bytes, so a line of non-ASCII text, such as a Chinese title, is cut where the client's 1024-byte limit falls. The `TOC0005` message now says "byte 1024". Lines of ASCII text are unchanged. This follows the client's byte-based reading of a UTF-8 file and has not yet been checked with a client probe.
- `checkFileReferences` (`@wow-addon/file-references`) ignores upper/lower case outside A–Z as well, as Windows does: `ärger.lua` finds `Ärger.lua` with `case-mismatch`. Before, it was `missing`.
- The game API dump AddOn no longer lists every global function a second time as a member of `_G`.
- Tooling: the TOC check of the selected-source tool accepts hyphen suffixes and the Forever and Camelot suffixes, like `parseToc`. The XML worker client rejects a request that is not an object before it arms a deadline. The type contract tests load only Node's types, so type packages in folders above the repository cannot make them fail. `scripts/selected-source-native.mjs` is formatted with the TypeScript formatter (whitespace only). CI uses its GitHub Actions at fixed commits.

## [1.0.0] - 2026-12-10

The first stable version. The 80 exports of the eight packages from 0.8.0 are `@public`, and the three new packages are `@beta`. It is a GitHub release with package files and is not published on npm. See the [migration guide](docs/MIGRATION-v0.8-to-v1.0.md) for the changes that can affect your code.

### New union members

- `GlobalKind` (`@wow-addon/global-registry`): `game-api`, for names that the game provides (issue #85). Code that switches over every kind needs a case or a default branch.

### Public exports and readonly fields (issue #103)

- The 80 exports of diagnostics, addon-metadata, toc-parser, global-registry, toc-metadata-adapter, lua-analysis, xml-parser and xml-analysis are now `@public`. The 16 exports of file-references, luals-globals and game-api-names stay `@beta`.
- Every field in diagnostics, addon-metadata, toc-parser and global-registry is now `readonly`, and their lists are `readonly` arrays. Results and behavior do not change, but code that writes to a result no longer compiles. See the [migration note](docs/MIGRATION-READONLY.md).
- The [API policy](docs/API-POLICY.md#rules-for-public-exports) states which version a new diagnostic code, a new union member or a change in results needs. From now on, new members of unions that the SDK returns are listed under a **New union members** heading.

### Names that the game provides (issue #85 A–D; new package `@wow-addon/game-api-names`)

- Add `parseGameApiDump`, `readGameApiNames` and `toGameApiDeclarations`, with the types `GameApiNames`, `GameApiName` and `GameApiValueType`. They read the names that the game provides, as collected in the user's own game, and give them to the global registry.
- `examples/game-api-names` has a dump AddOn that saves the game's global names and their types at login, and a script that turns the saved file into JSON. The SDK ships no API data, because no list we found may be copied freely.
- `GlobalKind` gains `game-api`. Code that handles every kind needs a case for it. See the [migration note](docs/MIGRATION-GAME-API-KIND.md).

### `$parent` names and XML templates (issue #79; `@wow-addon/xml-analysis`)

- `analyzeXml` now declares frame names that start with `$parent`, and the named children of inherited templates, by the rules seen on Classic Era 1.15.9 (build 71313). Names that depend on untested cases or unknown templates still get no declaration.
- New optional option `templates` and result field `templates`, with the types `XmlTemplate` and `XmlTemplateChild`, pass templates from one file to the files loaded after it.
- This is a change in behavior: the same XML can give more declarations. See the [migration note](docs/MIGRATION-XML-PARENT-NAMES.md).
- `examples/luals-globals` passes templates between XML files. The repository's own XML check was updated for the new result.

### Evidence for `$parent` names and XML templates (issue #79; documentation only, SDK packages unchanged)

- Record how Classic Era 1.15.9 (build 71313) names frames that start with `$parent`, and frames that come from XML templates. The SDK does not use these results yet. Other game versions were not tested.

### Global names for Lua Language Server (issue #84 A–D; new package `@wow-addon/luals-globals`)

- Add `createLuaLsGlobals(declarations, options?)`. It turns the global names that the TOC, Lua and XML analysis find into a `---@meta` file for Lua Language Server. It writes no files and changes no editor settings.
- Names that apply only to some game versions, names that are not valid in Lua 5.1, and `goto`, are left out and listed with a reason. `goto` is left out because later Lua versions reserve it.
- `examples/luals-globals` shows two AddOns and a script that creates the file.

### Missing files and wrong upper/lower case in paths (issue #83 A–D; new package `@wow-addon/file-references`)

- Add `checkFileReferences(root, references)`. It checks whether each referenced file exists below a folder you choose, can be opened and is written with the same upper/lower case. The new codes are `FILE0001` to `FILE0004`.
- This is the only package with file system access. The architecture check rejects Node.js modules in the other eight, and their API and behavior do not change. `@types/node` is a new development dependency.

### More evidence from Classic Era (issue #82 A–D; documentation and tests, SDK packages unchanged)

- Record which TOC file Classic Era 1.15.9 (build 71313) loads when several variants exist, and where it looks first for a file that an XML file refers to.
- Record the parameters of `OnPlay`, `OnPause` and `OnLoop`, and of the handlers on 11 animation elements. Other game versions were not tested.

## [0.8.0] - 2026-12-08

This is the first version with package files, as a GitHub pre-release. It is not published on npm. See the [migration guide](docs/MIGRATION-v0.7-to-v0.8.md) for the changes that can affect your code.

### Larger TOC files in the acceptance check (issue #80 A–D; repository tooling, SDK packages unchanged)

- The selected-source scripts read a TOC of up to 16 MiB. The limit was 8 MiB, and an AddOn with a larger TOC was blocked. `toc-size-limit` now applies above 16 MiB.
- For a TOC above 8 Mi characters, custom `X-` fields other than `X-Embeds` are parsed but not kept. Results for smaller files and the limits for memory, time and reply size do not change.

### One option for large files in the corpus check (issue #81 A–D; repository tooling, SDK packages unchanged)

- Add the option `--include-large-files` to `scripts/inspect-addon-corpus.mjs`. It means exactly `--lua-input-profile corpus-files --max-file-bytes 33554432`, requires `--lua-analysis` and cannot be combined with those two options. The defaults do not change.
- Both READMEs and the local testing guide use the option in the command for a whole AddOns folder.

### Undeclared `xsi` on the XML root (issue #76 A–D; `@wow-addon/xml-parser` and `@wow-addon/xml-analysis` behavior change)

- `parseXml()` accepts an undeclared `xsi` prefix on the root attribute `xsi:schemaLocation`. The result is complete and has the new warning `XML0006`. It was previously rejected with `XML0002`. Classic Era 1.15.9 (build 71313) loads such files.
- Every other undeclared prefix is still `XML0002`. `{ namespaceAware: false }` does not change.
- `analyzeXml()` passes the warning on and does not become incomplete because of it. A complete result can therefore have a diagnostic, so check `complete` or `severity` instead of the number of diagnostics.
- Use the two packages from the same release. An earlier `analyzeXml()` gives `XUI0002` for a file with this warning. No types or exports change.

### Report skipped XML handlers (issue #78 A–D; `@wow-addon/xml-analysis` behavior change)

- `analyzeXml()` gives an `XUI0004` warning and `complete: false` when it skips a handler because the policy does not list its name. It also does so for a handler container whose owner is not a listed frame element. Both were previously skipped without a diagnostic.
- Other facts are unchanged, and names are still compared exactly. Policies without `handlerContainers` keep their results. A policy that lists only some handlers can now give incomplete results. No types, exports or codes change.

### Literal names in `_G` (issue #77 A–D; `@wow-addon/lua-analysis` behavior change)

- `analyzeLua()` treats `_G.Foo` and `_G["Foo"]` like `Foo`. Assignments and `function _G.Foo()` give a declaration, and reads give no `LUA0004` warning. One `local _G = _G` directly in the source is treated as the same table if the name `_G` has no other meaning there.
- Reads with a computed name, such as `_G[name]`, no longer give `LUA0004`. Assignments with a computed name and other uses of `_G` still do, and so do functions such as `setfenv`, also through `_G`.
- Files that previously had only supported uses of `_G` are now `complete`, and their direct declarations are no longer `unknown`. After `local _G = _G`, each unsupported use has its own warning. No types, exports or codes change.

### List affected files in the corpus check (repository tooling, SDK packages unchanged)

- Add the option `--list-problems` to `scripts/inspect-addon-corpus.mjs`. It adds `problems`, which names each file with a parser error or a blocked check, and `omittedProblems`, which counts entries beyond the first 1,000. Without the option, the report still contains no file names.

### Corpus command on Windows (repository tooling, SDK packages unchanged)

- `npm run test:corpus` on Windows accepts an AddOns directory whose path contains spaces. It previously failed with `unreadable-root` before reading any file. The build now runs in `pretest:corpus`, so npm's `--ignore-scripts` option skips it.

### TOC section headings are comments (issue #10; `@wow-addon/toc-parser` behavior change)

- `parseToc()` returns a nonempty `##` line with no colon and no square bracket, such as `## Core ##`, as a `comment` entry. It previously returned an `invalid` entry and a `TOC0001` error.
- A line that starts with a known field name but has no colon, such as `## SavedVariables MyDB`, remains `invalid` with `TOC0001`. Its message is now `Missing colon after TOC field <name>`. Other malformed lines are unchanged. No types or exports change.

### Faster processing of large inputs (`@wow-addon/global-registry`, `@wow-addon/lua-analysis` and `@wow-addon/xml-analysis`; results unchanged)

- `buildGlobalRegistry()` no longer searches all earlier declarations of a name to find a scope conflict. `analyzeLua()` and `mapXmlValueRanges()` also do less repeated work.

### Owner-specific inline handler contexts (issue #11 A–D; private tooling, SDK packages unchanged)

- Add the optional field `owner` to a handler row in the private inline Lua profile. A row for the exact owner element is used before a row without `owner`. Without either, the body is still skipped and reported as missing context. Profiles without the field keep their behavior and normalized shape.

### Selected-source acceptance with known deviations (issue #11 A–E; private tooling, SDK packages unchanged)

- Add `scripts/accept-selected-addon-sources.mjs`. It performs one full selected-source run and compares every remaining error with an exact private list of known deviations. Only `TOC0001`, `LUA0002`, `XML0002` and a TOC above the 8 MiB read limit can be listed, each bound to path, SHA-256, cause and diagnostic count. The run's own status, counters and limits are unchanged.

### Selected-source status separates warnings from errors (issue #11; private tooling, SDK packages unchanged)

- A selected-source run or group whose only diagnostics are warnings now has status `incomplete` instead of `failed`. Error diagnostics and all technical failures still give `failed`, `passed` still requires no diagnostics, and exit codes and counters are unchanged. The grouped runner can therefore reuse a warnings-only group after its existing source verification.

### Selected-source AddOn-root fallback (issue #11 A; private tooling, SDK packages unchanged)

- Add the optional graph-profile field `pathPolicy.xmlReferenceFallback`. With `'addon-root'`, an XML Include/Script whose XML-directory target is missing is looked up once more from the AddOn directory. `graph.addonRootFallbackReferences` counts the targets found this way. Omitting the field, or setting `'none'`, keeps the previous lookup. Stored group receipts without the new counter are analyzed again.

### Selected-source Include policy (issue #11 B; private tooling, SDK packages unchanged)

- Add the optional graph-profile field `pathPolicy.includeTargets`. With `'xml-and-lua'`, an XML Include may target a Lua file, which is analyzed like a Script target. Omitting the field, or setting `'xml'`, keeps the previous behavior and normalized profile shape.

### Selected-source discovery skips version-control directories (issue #11 A–D; SDK packages unchanged)

- Broad discovery no longer lists `.git`, `.svn` or `.hg` directories and reports their count as `discovery.excludedVcsDirectories`. Explicit references into them still resolve, with per-language `explicitlyReferencedOutsideDiscoveryFiles` preserving the completed-discovery accounting equation. Version-control churn during a run no longer makes discovery incomplete.

### Selected-source batch provenance (issue #11 step 7; private tooling)

- Version the grouped batch receipt and bind it to the SDK commit/tracked diff, Node runtime, exact profile-file digests, Lua input mode and optional complete WoW client build identity. Include this identity in each group resume digest; keep all local paths and source bytes out of receipts.

## Source versions 0.3.0 to 0.7.0 (not published)

### v0.7.0 explicit inline Lua (source version; not published)

- Implement approved A–E: explicit chunk/function-body context with bounded owned parameters and current-function vararg checks, plus disjoint original-XML range sidecars. Add five beta exports (78 overall: 16 runtime / 62 type-only) without changing core contracts, schemas, package edges or backend pins.
- Compose actual inline Lua analysis in the supervised XML worker only under an explicit separate context profile. Preserve decoded declarations and ordered original-source sidecars; distinguish missing contexts, syntax rejects, lexical incompleteness and technical blocks. Whole-file validation and matching source rereads precede aggregate credit.
- Fix reproduced iterator ownership, provider option-budget ordering and malformed namespace projection issues. Use bounded descriptor reads for Lua/XML and cover inode/path replacement plus Linux FIFO races with authored tests.
- Harden alternative dependency fields, actual backend entry provenance and canonical strict API Extractor configuration. Advance all eight workspace versions/internal ranges together; preserve all 84 external lock records and existing package payload contracts. Detailed acceptance and outstanding installed-context/graph work are recorded in [the implementation review](docs/REVIEW-INLINE-LUA-v0.7.0.md).

### v0.6.0 XML facts (source version; not published)

- Add the user-approved optional xml-analysis leaf with eight beta exports (73 overall), explicit expanded-name caller policy, unknown frame candidates, unresolved Script/Include references and original-source mapped chunk/handler bodies. Preserve all seven earlier APIs and 84 existing external lock records.
- Validate own-field option snapshots and bounded numeric array cells; deep-copy sources/maps/conditions, preserve duplicate names and fail closed on input/backend/resource errors. Reject ambiguous nested inline elements and inconsistent backend ancestry. Keep templates, `$parent`, inherited names and activation unresolved.
- Add explicit opt-in provider corpus profiles, exact worker envelopes and per-file atomic accounting/source integrity, including warning-source validation. Syntax verdicts stay independent; inline bodies are not counted as parsed Lua and referenced files are not opened.
- Add authored API, semantic, resource, ownership, backend, worker, corpus and distribution regressions. See the provider migration and dated acceptance record for actual results and limitations. The installed provider run awaits a prepared explicit profile; no tag, package publication or game-source modification is performed.

### Corpus tooling follow-up (issue #26; SDK contracts unchanged)

- Add per-file TOC discovery/read/parser/invariant accounting and Lua invariant/discovery counters. Stage all TOC/Lua projection metrics until validation completes, so malformed late records cannot retain parsed, diagnostic, declaration or activation credit.
- Replace TOC stat-then-readFileSync with a bounded read-only descriptor helper, exact bigint identity/times, growth/replacement detection, final pathname checks and deterministic descriptor cleanup. Use nonblocking open where supported to reject FIFO substitution.
- Add isolated real-SDK projection/read-error integration cases and native file-race tests. The Linux FIFO case has a bounded child and is explicitly skipped on Windows; supported-platform acceptance is recorded with exact CI evidence in the focused PR. Public SDK packages, versions, APIs and payloads are unchanged.

### v0.5.0 XML syntax and original provenance (source version; not published)

- Add the approved optional xml-parser package with nine beta exports (65 overall), exact saxes 6.0.0 / xmlchars 2.2.0 pins and complete retained notices. Preserve all six earlier API contracts/reports and 82 unrelated external lock records.
- Parse XML 1.0 with default namespace constraints into independent flat elements, ordered attributes/text and decoded values mapped to original BOM/line-ending/UTF-16 spans. Reject DTD/XML 1.1, malformed input and fixed resource-limit violations without exposing prefix projections or executing source.
- Add fixed supervised XML workers and explicit read-only --xml-analysis corpus support, separating actual verdicts from transport/resource/worker blocks and checking original sources/mappings/hash equality.
- Verify 296 tests plus architecture, dependencies, snapshots, strict API Extractor, backend/license hashes and actual seven-package payloads. Actual XML corpus: all 1,199 files receive verdicts, 1,146 accepts / 53 explained syntax/namespace rejections, zero blocked files or invariant failures and unchanged hashes. The full command remains failed; XML providers, inline Lua and selected-source traversal remain open in #11. See the dated XML review and PR #25 for exact-head supported CI/review acceptance.

### v0.4.1 opt-in Lua corpus profile (source version; not published)

- Add the approved LuaAnalysisProfile beta type and readonly profile/allowShebang options, preserving the bounded default and original five core APIs. Total: 56 beta exports, no new dependency or schema.
- Add fixed larger input/node/depth limits, explicit equal-width hashbang handling, supervised parser thread with 8 MiB stack and separate corpus deadline/heap/output budgets.
- Add explicit corpus-files CLI transport with strict UTF-8 first, BOM-guarded byte preservation, decode counters, failed-coverage accounting and unchanged original files. Dynamic uncertainty and absent XML/reference integration remain visible.
- Add focused input/node/loader/type/default/transport/worker regressions and native small-budget thread heap-exhaustion cleanup. Final corpus/CI evidence is linked from #11 and the implementation PR.

### v0.4.0 actual Lua syntax/provider preview (source version; not published)

- Add the approved optional lua-analysis package with three beta exports (55 overall), internal syntax/provider separation and the exact reviewed MIT luaparse 0.3.1 dependency. Existing five core runtime dependency directions and API shapes remain unchanged.
- Parse the explicit Lua 5.1/BOM/UTF-16/resource profile without executing input. Extract exact lexical assignments/functions, exclude locals/members, copy inherited restrictions and retain unknown flow/dynamic-environment behavior.
- Correct two verified backend Lua 5.1 defects using token-based equal-width parse adaptation: optional break semicolons and multiline literal-call chaining. Preserve negative grammar guards, original source positions and unchanged upstream source/license bytes.
- Validate inherited conditions, initialize lexer token state between inputs and correct backend loop-header scope annotations in a bounded source-order walk. Seven review regression groups cover fresh-process error determinism and lexical scope boundaries.
- Add API/catalog/scope/resource/ownership/real-provider-composition tests, bounded persistent worker supervision and opt-in private corpus reporting. All 207 integrated tests and strict architecture/API/hash/package gates pass locally; final supported CI is recorded in the implementation PR.
- Actual corpus: 5,242 Lua files considered, 5,105 syntax accepts / one explicit-profile rejection, 136 encoding/budget blocks and zero worker/read/backend failures. All failures remain visible. XML/reference graph and overall three-parser acceptance remain open.
- Extend exact distribution assertions to five unchanged four-file core payloads plus the new six-file Lua payload; validate its sole external pin and installed backend source/license hashes. Preserve all existing third-party resolutions while adding the one approved dependency.

### v0.3.5 core architectural-freeze candidate (source version; not published)

- Advance all five workspaces/internal ranges and root/lock records to 0.3.5 without changing any of the 81 third-party dependency records.
- Map every core milestone criterion to reviewed source/contracts, regression tests, supported-platform gates and distribution evidence in the release-readiness record. Retain the five acyclic core boundaries and 52 beta exports.
- Keep actual Lua/XML parsing/providers/reference graph, built-in client policy verification and remaining strict-heading recovery explicit follow-ups. No tag, npm publication, consumer stability or clean full-corpus result is claimed.

### Pre-freeze review checkpoint

- Name and export the existing policy rule as beta `ConditionEvaluationRule` at the user's request (52 total exports); preserve structural fields, readonly restrictions, policy JSON and runtime behavior.
- Record every export's consumer purpose, exhaustive-union compatibility risks, evaluator placement rationale and remaining real-provider/dialect evidence. Correct stale static-vs-resolved wording.
- Record the user-selected solo-owner protection: PRs, four up-to-date required GitHub Actions checks and administrator enforcement; chat sign-off is distinct from a GitHub approving review.
- Classify all 19 remaining corpus errors as unsupported nonempty heading syntax, retain failures and extend authored strict-heading regressions without copying installed sources. No v0.3.5 freeze, source version bump, parser dependency or release publication is claimed by this checkpoint.

### v0.3.4 composed resolved globals (source version; not published)

- Add the six approved resolver contracts/function in the existing adapter leaf (51 beta exports total), with independent resolved-result schema 1 and unchanged metadata/environment schemas 2/1.
- Select exact TOC variants before consuming their metadata/provider declarations. Preserve logical/variant/provider/original identity and deep provenance copies; expose known active names separately from unchanged static activation flags.
- Retain selected inactive/unknown entries and explicit partial completeness. Validate root/association/selected projections, exclude invalid groups and emit SV0001 only for known-active coexisting declarations under logical IDs.
- Add type/identity/selection/provider/conflict/mutation/invalid-shape regressions and a bounded opt-in composed corpus profile. Retain original TOC errors and Lua/XML parser absence.

### v0.3.3 conservative condition evaluation (source version; not published)

- Add the approved neutral ResolvedAvailability type and four adapter exports for explicit-policy condition evaluation (45 beta exports total). Preserve five package boundaries and metadata/environment schemas 2/1.
- Match provider/name pairs and caller-defined include/exclude comparisons, OR arguments within each rule and combine valid conditional outcomes with conservative AND. Unknown/empty/malformed provenance never activates; structural invalidity and unknown static activation take precedence.
- Return fixed issue codes/reasons and independent canonical source copies without mutating static registry records or interpreting raw syntax. No built-in WoW condition table is introduced.
- Add type/truth-table/validation/mutation/provider-isolation regressions and optional bounded condition-profile corpus checks. Unknown outcomes remain visible and fail that opt-in check; counts do not establish resolved visibility.

### v0.3.2 condition provenance (source version; not published)

- Add the approved provider-neutral `ConditionDescriptor` beta export and optional readonly `GlobalDeclaration.conditions` field (40 exports total). Keep metadata schema 2, environment schema 1 and the existing five dependency boundaries.
- Preserve TOC condition provider identity, name/value order, raw spelling and exact UTF-16 source spans in independent adapter copies. Empty lists omit the new property; legacy declarations without provenance remain accepted.
- Keep static activation/listing, TOC-path identity, registry reference retention and SV0001 behavior unchanged. Missing/empty provenance never establishes condition truth.
- Add type, range, duplicate, mutation-isolation, opaque-provider and malformed-header regressions. The read-only corpus runner verifies adapter-copy/JSON invariants and reports only aggregate declaration/descriptor counts.

### v0.3.1 explicit-policy selection (source version; not published)

- Add the approved pure `selectTocVariant` seam and four beta contracts in `toc-metadata-adapter` (39 exports total). Apply caller-supplied versioned priorities and exact optional applicability constraints without inventing a built-in game-loader policy.
- Validate identity/source projections, exact unsuffixed fallback, unknown environments, invalid records and duplicate IDs; report canonical ambiguity/unresolved issues without mutating inputs or static registry behavior.
- Add type contracts and behavior regressions for permutation invariance, case/Unicode/paths, malformed policies/sources, sparse lists, exact constraints and copied issue provenance. Metadata remains schema 2; environment remains schema 1.
- Add opt-in aggregate corpus selection profiles for immediate-folder TOCs, with configuration limits and source-read gating. The example policy selects 98 of 100 local groups without hiding existing TOC diagnostics or claiming game-loader conformance.

### Client selection evidence tooling

- Add a staging-only generator for eight synthetic TOC-selection/comment scenarios with distinct local Lua markers, MIT licenses and a final hashed manifest. Refuse existing outputs and resolved AddOns paths; installation and runtime observations remain separate user actions.
- Add five integration checks for deterministic generated content, references, input validation and output preservation. No built-in loader policy or runtime conformance is inferred.

### TOC corpus fidelity follow-up

- Recognize empty hash-only separators as comments, preserving original raw text and UTF-16 ranges.
- Accept dotted custom `X-` metadata names while preserving duplicate spelling/value provenance and condition ranges. Ordinary dotted names and malformed annotations remain errors.
- Add six focused regression cases. The same local 434-TOC corpus reduces TOC0001 diagnostics from 194 to 19, with 347 SavedVariable declarations unchanged; the run remains failed on outstanding findings and Lua/XML remain inventory-only.

### v0.3.0 contract foundation (source version; not published)

- Add approved client-environment schema 1, explicit unknown fields, caller-owned logical AddOn identity and exact TOC-variant identity. Preserve metadata schema 2 and the previous 30 beta exports; four additive beta exports bring the total to 34.
- Add positive/negative TypeScript contract tests and runtime compatibility/identity examples.
- Add a bounded read-only local TOC corpus runner with source-range/JSON checks, aggregate-only output and explicit unimplemented Lua/XML status. Record the actual installed-corpus diagnostics rather than declaring a false pass.
- Use locked PowerShell installs, enforce Node 22+, check native exit statuses and run strict API/package gates.
- Assert actual npm dry-run file lists and reject extra assets or missing licenses in all five packages.
- Add migration guidance, complete repository review coverage and a detailed execution plan through v0.3.5 and subsequent TOC/Lua/XML parsing.

### Repository hardening (merged in PR #5)

- Test Node 22 and 24 on both Windows and Linux; retire EOL Node 20.
- Discover tests deterministically and fail if no test files are found.
- Make build explicit in the validation pipeline and audit public package entry points.
- Normalize source line endings and document portable quick-start commands.
- Committed the reviewed npm 10.9.2 lockfile; CI installs reproducibly with `npm ci` on Windows/Ubuntu and Node 22/24.
- Reviewed 30 `@beta` exports, preserved their TSDoc descriptions, and committed five API reports with declaration baselines.
- Made strict API Extractor and npm package validation mandatory CI gates.
- Added identical MIT `LICENSE` files to five publishable workspaces and license-consistency validation.


### Review follow-up

- Fix TOC0001 end positions after recognized header conditions are removed.
- Allow static `import(specifier, options)` without bypassing architecture rules; `require()` retains a single-argument restriction.
- Add six regression tests without changing the public TypeScript API.


### Fixed

- Reject unknown or malformed TOC header conditions instead of exposing globals unconditionally (TOC0001).
- Correct diagnostic spans for trailing empty and whitespace-only CSV cells (TOC0004).
- Detect forbidden TypeScript import type references and reject non-static module loads in architecture checks (ARCH0001).
- Use Node test discovery without shell globbing; add Windows/Node 20 CI coverage.

- Planned: client/TOC selection, condition provenance, tri-state evaluation and resolved global views through [v0.3.5 roadmap #7](https://github.com/Zilvereyes/wow-addon-sdk/issues/7) and [design issue #6](https://github.com/Zilvereyes/wow-addon-sdk/issues/6).
- Under review: separating provider `GlobalDeclaration` input from consolidated `GlobalSymbol` output; not yet implemented in the v0.2.0 API.

## 0.2.0 - 2026-11-15

- Added standalone `@wow-addon/diagnostics` package with UTF-16 `SourcePosition` and `SourceRange`.
- Added `@wow-addon/global-registry` and `@wow-addon/toc-metadata-adapter`.
- Renamed/decoupled `savedvariables-registry` as part of the provider-neutral registry design.
- Added stable diagnostic codes and contract migration notes.
- Added source import-boundary audits, dependency-cruiser configuration, API declaration snapshots, tests and CI.
- **Breaking:** `SourceRange` changed from flat coordinates to `{start:{line,column},end:{line,column}}`.

## 0.1.0 - 2026-11-15

- Initial prototype: TOC parser, metadata model and SavedVariables registry.

[Unreleased]: https://github.com/Zilvereyes/wow-addon-sdk/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/Zilvereyes/wow-addon-sdk/releases/tag/v1.2.0
[1.1.0]: https://github.com/Zilvereyes/wow-addon-sdk/releases/tag/v1.1.0
[1.0.0]: https://github.com/Zilvereyes/wow-addon-sdk/releases/tag/v1.0.0
[0.8.0]: https://github.com/Zilvereyes/wow-addon-sdk/releases/tag/v0.8.0
