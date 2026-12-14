# Version history and roadmap

This page holds the technical version notes that used to be in the [README](../README.md). Each note describes its own milestone. For all changes, see the [changelog](../CHANGELOG.md).

## Notes by version

v0.3.0 adds separate environment schema 1 and caller-owned logical/variant identity contracts. v0.3.1–0.3.3 provide explicit-policy selection, provenance and conservative evaluation. v0.3.4 composes them into a resolved view: known active names, selected declaration origins and active-only scope conflicts. Static APIs retain their behavior. Metadata remains schema 2; the original 30 beta exports are preserved (52 at core freeze, 56 with approved Lua profiles), and no built-in WoW-loader policy is inferred. See [core migration](MIGRATION-v0.2-to-v0.3.md), [Lua migration](MIGRATION-v0.3-to-v0.4.md), [selection](DESIGN-v0.3.1.md), [provenance](DESIGN-v0.3.2.md), [evaluation](DESIGN-v0.3.3.md) and [resolution design](DESIGN-v0.3.4.md). For optional read-only installed-AddOn checks, see [local corpus testing](LOCAL-CORPUS-TESTING.md). The [pre-freeze review](PRE-FREEZE-REVIEW.md), [surface inventory](PUBLIC-SURFACE.md) and [detailed plan](EXECUTION-v0.3.5.md) record acceptance and remaining actual Lua/XML work.

The [v0.3.5 acceptance record](RELEASE-READINESS-v0.3.5.md) maps the integrated five-package core freeze to implementation, review and CI gates. v0.4.0 adds three approved Lua beta exports (55 at that milestone), retaining metadata/environment/result schemas. `analyzeLua(text, sourcePath, { addonId })` returns declarations/diagnostics without exposing a backend AST or executing Lua. Direct chunk bindings differ from runtime-unknown flow/function assignments; dynamic environment access stays incomplete. This does not complete the broader three-parser project goal.

v0.4.1 adds the explicitly approved [corpus profile](DESIGN-LUA-CORPUS-PROFILE.md). `profile: 'corpus'` selects larger fixed limits, and `allowShebang: true` enables equal-width header preprocessing. Both are opt-in. The local `--lua-input-profile corpus-files` preset also labels byte-preserving transport for BOM-free invalid UTF-8; it does not infer intended Unicode or execute source. Direct SDK callers own process/stack/heap/deadline supervision. That milestone had 56 beta exports; core schemas and the pinned Lua backend remain unchanged.

v0.5.0 implements the explicitly approved XML A–F syntax increment. `parseXml(text, sourcePath)` returns schema 1 with flat preorder elements, original-order text, namespace-aware names and decoded-value mappings to original UTF-16 ranges. DTDs and XML 1.1 are rejected; failures return empty projections and fixed diagnostics. Namespace constraints are enabled by default; the SDK alone permits explicit `{ namespaceAware: false }`. No source is executed or referenced file fetched. The seven-package surface has 65 beta exports (14 runtime and 51 type-only). The local `--xml-analysis` opt-in uses strict UTF-8 with BOM retention, bounded reads and a supervised worker; aggregate syntax verdicts remain separate from blocked work. See [XML migration](MIGRATION-v0.4-to-v0.5.md) for limits and remaining acceptance boundaries.

v0.6.0 adds the approved explicit-policy XML fact provider. `analyzeXml(text, sourcePath, {addonId,policy})` returns candidate frames, unknown declarations, unresolved Script/Include references and inline chunk/handler bodies mapped to original source. It adds eight beta exports (73 overall across eight packages), depending only on xml-parser, diagnostics and global-registry. The provider itself does not invoke Lua analysis or traverse references. See [migration](MIGRATION-v0.5-to-v0.6.md) and [what a profile means](XML-PROVIDER-PROFILES.md).

v0.7.0 implements approved inline Lua A–E with explicit chunk and function-body contexts in `analyzeLua`, disjoint original-source sidecars from `mapXmlValueRanges`, and opt-in corpus composition through a separate context profile. Parameters are explicit locals. Five new beta exports bring the eight-package surface to 78 (16 runtime, 62 type-only). See the [migration and runnable example](MIGRATION-v0.6-to-v0.7.md).

v0.8.0 is the first version with package files, as a GitHub pre-release. It changes some TOC, Lua and XML results but no types or exports. See the [migration guide](MIGRATION-v0.7-to-v0.8.md).

v1.0.0 is the first stable version. The 80 exports of the eight packages from v0.8.0 are `@public`, and the fields of the oldest four are `readonly` ([#103](https://github.com/Zilvereyes/wow-addon-sdk/issues/103)). Three new packages are included as `@beta`: `file-references` finds missing files and wrong upper/lower case in paths ([#83](https://github.com/Zilvereyes/wow-addon-sdk/issues/83)), `luals-globals` writes the global names of AddOns in a file for Lua Language Server ([#84](https://github.com/Zilvereyes/wow-addon-sdk/issues/84)), and `game-api-names` reads the names that the game provides, collected by a dump AddOn in the user's own game ([#85](https://github.com/Zilvereyes/wow-addon-sdk/issues/85)). XML analysis also works out `$parent` names and the children of templates ([#79](https://github.com/Zilvereyes/wow-addon-sdk/issues/79)). See the [migration guide](MIGRATION-v0.8-to-v1.0.md).

v1.1.0 reads TOC files with a hyphen before the client suffix, as in `Name-Vanilla.toc` ([#108](https://github.com/Zilvereyes/wow-addon-sdk/issues/108)), and the `Forever` and `Camelot` suffixes ([#110](https://github.com/Zilvereyes/wow-addon-sdk/issues/110)). It also has the fixes from the code review of 2026-12-13. No exports or types change. See the migration notes for [the hyphen](MIGRATION-TOC-HYPHEN-SUFFIX.md) and [the Forever and Camelot suffixes](MIGRATION-TOC-FOREVER-SUFFIX.md).

v1.2.0 has the fixes from the harness review of 2026-12-14. `parseToc` gives the new warning `TOC0007` for a TOC line that holds only conditions, instead of an empty file path. The Lua Language Server example skips files it cannot read and accepts AddOns with only suffixed TOC files. No exports or types change.

PR #30 implements private tooling for traversal from the selected TOC, supervised parsing of referenced Lua and XML, and resolution with original source positions. The first full runs did not finish within the operation limit. Later runs did, and a full run was [accepted with known deviations](STAGE-7-ACCEPTANCE.md) on 2026-12-07. See the [implementation plan](IMPLEMENTATION-SELECTED-SOURCE-GRAPH.md) and [corpus evidence](REVIEW-SELECTED-SOURCE-CORPUS.md).

See also the [v0.1 → v0.2 migration guide](MIGRATION-v0.1-to-v0.2.md).

## Dependencies and guarantees

The five original core packages retain their dependency rules. The separately approved Lua extension depends on registry/diagnostics and exactly `luaparse@0.3.1`; providers need no TOC-adapter import. The approved XML extension depends on diagnostics and exactly `saxes@6.0.0` / `xmlchars@2.2.0`. See [the Lua profile and limits](DESIGN-LUA-ANALYSIS.md) and [XML migration and limits](MIGRATION-v0.4-to-v0.5.md).

- `diagnostics` has no package imports.
- `addon-metadata` and `global-registry` can only depend on `diagnostics`.
- `toc-parser` can depend on `diagnostics` and `addon-metadata`, never the registry.
- `toc-metadata-adapter` connects the two domains without reversing their dependency direction.
- Source positions use **zero-based UTF-16 offsets with exclusive end ranges**.
- Static APIs preserve conditions and omit conditional symbols from `listGlobals()` by default. Explicit evaluation/resolution APIs derive availability under caller-supplied policies.

## Detailed non-goals (v0.7.0)

This release does **not**:

- Interpret Blizzard FrameXML semantics or prove the Classic Era runtime dialect from an XML/Lua grammar profile.
- Infer active XML globals or resolve the actual loader reference graph. Unknown frame candidates and three syntax parsers do not establish full AddOn parsing or active-source reachability.
- Resolve `$parent` frame names or infer saved-variable types.
- Infer an automatic WoW-loader TOC/condition policy. Selection, condition evaluation and resolved views use explicit caller policies and source associations.
- Depend on VS Code, Lua Language Server or AI tooling.
- Modify a user's `.vscode/settings.json` or generate runtime Lua initialization.
- Bundle or redistribute Blizzard-owned source files or game assets.

Those capabilities belong to separately versioned future adapters and analysis packages.

## Roadmap

The versions up to `1.2.0` are finished. Versions `0.3.0` to `0.7.0` exist only as source code.

| Version | Content |
| --- | --- |
| `0.2.x` | Five packages, diagnostics, registry, adapter, architecture checks |
| `0.3.0` | Versioned client environment and logical AddOn identity contracts |
| `0.3.1–0.3.4` | Active TOC selection, condition provenance, tri-state evaluation and resolved global views |
| `0.3.5` | **Architectural Freeze**: API snapshots, environment regression coverage, migration docs, licensing and packaging gates |
| `0.4.x` | Approved Lua syntax/provider analysis and actual local corpus tests |
| `0.5.0` | Approved XML syntax and original-source decoded mappings; opt-in read-only corpus transport |
| `0.6.0` | Approved explicit-policy XML fact provider and mapped inline bodies |
| `0.7.0` | Explicit inline Lua contexts, disjoint source mapping and opt-in corpus composition |
| `0.8.0` | Literal names in `_G`, TOC headings as comments, reports of skipped XML handlers and undeclared `xsi`. Private tooling for the selected-source reference graph, [accepted with known deviations](STAGE-7-ACCEPTANCE.md). |
| `1.0.0` | **Consumer API Stability**: eight `@public` packages with `readonly` fields and rules for new versions. Three new `@beta` packages for file references, Lua Language Server globals and game API names. `$parent` names and XML templates. |
| `1.1.0` | TOC client suffixes after a hyphen, the `Forever` and `Camelot` suffixes, and the fixes from the code review of 2026-12-13. |
| `1.2.0` | The `TOC0007` warning for a TOC line without a path, and the fixes from the harness review of 2026-12-14. |

No planned work is open. New work starts as a [GitHub issue](https://github.com/Zilvereyes/wow-addon-sdk/issues).

Publishing on npm is [postponed](https://github.com/Zilvereyes/wow-addon-sdk/issues/86#issuecomment-7532774868) until someone needs it.

The following is not planned, because no concrete need has been described. A new issue can be opened if one appears.

- AddOn packaging and publishing, for example to CurseForge or Wago
- TypeScript-to-Lua and Luau support
- Incremental parsing for editors
- Ready-made lists of globals from common libraries
- More XML areas, such as fonts, bindings and most of animations

An architectural freeze in `0.3.5` **is not** a promise of stable public APIs. See [API Policy](API-POLICY.md) and [v0.3.5 roadmap](ROADMAP-v0.3.5.md).
