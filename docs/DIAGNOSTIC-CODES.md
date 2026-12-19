# Stable diagnostics codes (v0.2.0)

| Code | Severity | Meaning |
| --- | --- | --- |
| `TOC0001` | error | Malformed TOC metadata directive |
| `TOC0002` | warning | Duplicate SavedVariable name, without a condition or under the same conditions |
| `TOC0003` | warning | Invalid Lua 5.1 identifier |
| `TOC0004` | warning | Empty list entry in a value that is not only spaces |
| `TOC0005` | warning | TOC line is longer than 1024 bytes in UTF-8 |
| `TOC0006` | warning | File path begins with whitespace |
| `TOC0007` | warning | File entry has no path, because the line holds only conditions such as `[AllowLoad Glue]` |
| `SV0001` | warning | Account and character scopes conflict for the same SavedVariable and AddOn ID |

The static registry reports `SV0001` if at least one declaration has no conditions
or both have the same conditions. It compares provider IDs exactly and ignores case in
condition names and values, condition order, and the order and repetition of
values. The warning points back to the earliest matching declaration in the
opposite scope. The resolver still warns whenever both scopes are known to be
active together, even if different conditions made them active.

Treat codes as stable identifiers, not display strings. Diagnostics messages are English for v0.2 but may be localized by downstream adapters.

Empty lines containing two or more hashes and optional trailing whitespace are comments, not `TOC0001`. Dotted custom names such as `X-Fixture-2.7-Module` are accepted in the `X-` namespace. Malformed/unknown header conditions remain errors and never expose unconditional globals.

A nonempty `##` line with no colon and no square bracket is a section heading and is returned as a comment, for example `## Core ##`. [A Classic Era client ignored such lines](TOC-SELECTION-CLIENT-PROBE.md#follow-up-lines-without-a-colon-2026-12-07). The line keeps `TOC0001` with the message `Missing colon after TOC field <name>` when it starts with one of these names, because a lost colon silently disables the field:

- `SavedVariables`, `SavedVariablesPerCharacter`, `LoadSavedVariablesFirst`
- `Interface`, `Title`, `Notes`, `Author`, `Version`, and localized names such as `Title-deDE`
- `Dependencies`, `RequiredDeps`, `OptionalDeps`
- `LoadOnDemand`, `LoadWith`, `LoadManagers`, `DefaultState`, `AllowLoad`, `AllowLoadGameType`
- custom names that start with `X-`

Names are compared without regard to case. A heading such as `## Interface files` is therefore still reported, and a misspelled field such as `## SavedVariable DB` is read as a heading. Neither kind of line produces metadata.

## v0.3.1 selection issues

These codes are emitted in `TocSelectionIssue`, which has a source array and permits environment-only issues without source. They do not change shared `Diagnostic` or parser diagnostics.

| Code | Result | Meaning |
| --- | --- | --- |
| `TOCSEL0001` | invalid | Invalid environment/policy/schema/logical AddOn input |
| `TOCSEL0002` | invalid | Invalid candidate identity/metadata projection/source, or duplicate exact variant ID |
| `TOCSEL0003` | ambiguous | Multiple candidates at the best available priority |
| `TOCSEL0004` | unresolved | Environment knowledge or policy applicability cannot be established |

`no-match` is a normal result with no issue. `selected` returns one exact variant ID. Source lists and issue ordering are deterministic; result references do not alias the input.

## v0.3.3 condition-evaluation issues

`ConditionEvaluationIssue` retains a source array and fixed messages without changing shared Diagnostic or parser codes. Availability is derived under an explicit caller policy and is distinct from static ActivationState.

| Code | Meaning |
| --- | --- |
| `CONDEVAL0001` | Invalid environment/policy shape, schema or rule configuration |
| `CONDEVAL0002` | Invalid/contradictory declaration/descriptor projection or unavailable static provenance |
| `CONDEVAL0003` | Unsupported provider/name under the explicit policy |
| `CONDEVAL0004` | Missing/empty arguments for a supported rule |
| `CONDEVAL0005` | Unknown client context or missing/unsupported required environment field |
| `CONDEVAL0006` | A supported condition excludes the declaration under the explicit policy |

A structurally valid false condition can make the overall conservative AND inactive while retaining issues for other unknown conditions. Invalid projections and unresolved static activation remain unknown. Neither raw annotation spelling nor an unsupported provider/name supplies implicit truth. Returned provenance is copied and canonical; no policy/argument values are echoed into messages.

## v0.3.4 resolution issues

Root/group failures use `GlobalResolutionIssue`; source selections retain TOCSEL issues and selected declaration evaluations retain CONDEVAL issues. SV0001 is computed only from known-active selected declaration copies under logical AddOn IDs.

| Code | Meaning |
| --- | --- |
| `RESOLVE0001` | Invalid/unknown root context, condition policy or input-list shape |
| `RESOLVE0002` | Invalid/duplicate AddOn input or malformed selected metadata projection |
| `RESOLVE0003` | Invalid provider association, batch shape or selected provider projection |

These fixed messages do not echo policy/argument values. Root issue sources and optional logical IDs preserve available provenance without fabrication. `complete=false` can retain independently known active names; unknown/unselected sources never contribute active globals. A known no-match is a normal empty selection. Result completeness concerns consumed projections/availability rather than parser diagnostic cleanliness.

## v0.4.0 Lua analysis

| Code | Severity | Meaning |
| --- | --- | --- |
| `LUA0001` | error | Invalid caller text/path/options/inherited-condition projection |
| `LUA0002` | error | Rejected by the explicit Lua 5.1/ASCII/BOM profile |
| `LUA0003` | error | Input/node/depth or parser stack resource limit |
| `LUA0004` | warning | Dynamic environment/code access outside the supported lexical projection |
| `LUA0005` | error | Backend failure or unavailable validated AST projection |

`LUA0004` is not reported for literal names in `_G`, such as `_G.Foo`, or for reads such as `_G[name]`. See [the rules for `_G`](DESIGN-LUA-ANALYSIS.md#lexical-provider-semantics).

All error results contain zero declarations, including an otherwise valid prefix before a syntax failure. Dynamic-environment warnings retain supported occurrences with static unknown activation and complete=false. Supported flow/function assignments can independently be unknown without a warning; analysis completeness is not runtime availability. Messages are fixed and do not echo raw source/backend errors. Original UTF-16 source points/ranges are retained; invalid API arguments without a usable path retain an empty file string rather than a fabricated filename. Tooling encoding/worker/read/input preflight failures have separate aggregate reasons and are not counted as completed syntax verdicts.

## v0.5.0 XML syntax

| Code | Severity | Meaning |
| --- | --- | --- |
| `XML0001` | error | Invalid caller text/path/options projection |
| `XML0002` | error | Invalid XML 1.0 syntax or enabled namespace constraints |
| `XML0003` | error | Fixed input/record/depth/decoded-output or parser stack resource limit |
| `XML0004` | error | DTD or XML declaration version forbidden by the XML 1.0 profile |
| `XML0005` | error | Backend failure or unavailable validated source/value projection |
| `XML0006` | warning | Undeclared `xsi` prefix accepted on the root attribute `xsi:schemaLocation` (added in v0.8.0) |

Every XML error returns `complete=false`, `elements=[]` and `text=[]`, even when an earlier prefix was valid. Fixed messages never echo source text or backend error strings. The exact supplied path is preserved when usable; invalid paths retain an empty diagnostic file. Positions use original zero-based UTF-16 coordinates and exclusive ends; a point inside a CRLF is anchored at its CR. No error means syntax/provenance completeness, with no schema, FrameXML, global-declaration or loader-reachability guarantee.

`XML0006` is the only XML warning ([rules approved in issue #76](https://github.com/Zilvereyes/wow-addon-sdk/issues/76#issuecomment-7526662413)). A file that starts like this is read as if `xsi` were declared as `http://www.w3.org/2001/XMLSchema-instance`:

```xml
<Ui xsi:schemaLocation="http://www.blizzard.com/wow/ui/">
```

The result is complete and has all elements and text. The warning is on the attribute name. `analyzeXml()` passes it on and does not become incomplete because of it. To remove the warning, declare the prefix or remove the attribute.

Every other undeclared prefix is still `XML0002`: other `xsi` attributes on the root, `xsi` on child elements or as an element prefix, and prefixes such as `foo`. A self-written probe showed that Classic Era 1.15.9 (build 71313) also loads files with undeclared prefixes in some of these places. The SDK accepts only the form found in real AddOns. With `{ namespaceAware: false }`, prefixes are not checked and there is no warning.

In corpus tooling, `XML0002` and `XML0004` are completed rejected syntax/profile verdicts. `XML0003`, `XML0001` and `XML0005` are blocked resource/backend work and do not increment `parsed.xml`; transport encoding, read, worker and invariant failures also remain separate from syntax verdicts. The aggregate `profileRejected` counter is a subset of `rejected`. Full parsing remains false until the XML provider and loader reference graph exist. See [XML migration](MIGRATION-v0.4-to-v0.5.md).

## v0.6.0 XML facts

| Code | Severity | Meaning |
| --- | --- | --- |
| `XUI0001` | error | Invalid caller text/path/policy/condition projection |
| `XUI0002` | error | Unusable syntax backend projection or provider backend failure |
| `XUI0003` | error | Provider option/output resource limit |
| `XUI0004` | warning | Unknown root, ambiguous recognized construct or skipped handler under explicit policy |

XML syntax/profile errors and the `XML0006` warning retain their XML codes and owned source records. XUI0001–3 return empty fact arrays. XUI0004 preserves independently extracted facts with complete=false, for example invalid virtual spelling, missing Include target, empty file target or nested elements inside recognized inline code. Expected virtual templates, inherits and unresolved `$parent` names remain retained facts without manufactured globals. Messages are fixed and private backend/option strings never enter them.

`XUI0004` also reports handlers that the policy skips ([rules approved in issue #78](https://github.com/Zilvereyes/wow-addon-sdk/issues/78#issuecomment-7521552656)):

| Element | Reported source |
| --- | --- |
| In a recognized handler container on a recognized frame, but not in `handlerElements` | The element, also when it is empty |
| A recognized handler container with child elements whose parent is not a recognized frame | The container, once |

Names are compared exactly, so `<Onload>` is reported when only `OnLoad` is listed. Add the name or the frame type to the policy to include the Lua text. A policy without `handlerContainers` does not look for handlers and gives no such warning.

Provider corpus validation requires each ambiguous element's exact warning source before committing any fact/map/diagnostic credit. Malformed projections are invariant failures; read, encoding, worker, resource and syntax rejection remain separate dispositions. Inline body facts are not Lua syntax verdicts. [Provider migration](MIGRATION-v0.5-to-v0.6.md) records the complete boundaries.

## File references (not in v0.8.0)

`checkFileReferences` returns these codes ([rules approved in issue #83](https://github.com/Zilvereyes/wow-addon-sdk/issues/83#issuecomment-7534609690)):

| Code | Severity | Result | Meaning |
| --- | --- | --- | --- |
| `FILE0001` | error | `missing` | The file is not in any of the folders to try |
| `FILE0002` | error | `unreadable` | The file, or a folder on the way to it, cannot be opened |
| `FILE0003` | warning | `case-mismatch` | The file exists, but its path is written with different upper/lower case |
| `FILE0004` | warning | `rejected` | The path was not checked |

The message of `FILE0004` contains the reason:

| Reason | Meaning |
| --- | --- |
| `outside-root` | The path leaves the selected folder |
| `invalid-path` | The path is empty or absolute, ends with a separator, or contains a name that Windows does not accept |
| `variable` | The path contains a variable such as `[Family]`. Expand it before the check. |
| `link` | The path goes through a symbolic link or junction below the selected folder |
| `wrong-type` | The path leads to something other than a file, such as a folder |
| `ambiguous` | Several names differ only in upper/lower case |

Names are compared one character at a time without regard to case, as on Windows, also outside A–Z: `ærø.lua` finds `Ærø.lua`. A character whose upper case is longer, such as `ß` (`SS`), only matches itself. There is no Unicode normalization.

## v0.7.0 explicit inline contexts and mapping

No diagnostic codes are added. Invalid Lua context/parameters or function-body `allowShebang:true` produce LUA0001; forbidden function-body BOM/hashbang and unavailable root varargs produce LUA0002. Context budget failures produce LUA0003. Existing chunk defaults and fixed message identities remain unchanged.

`mapXmlValueRanges` uses XUI0001 for invalid source/value/query projections and XUI0003 for bounded input/output failure. It returns no mapping prefix on failure. An over-limit path has an empty diagnostic file rather than a truncated identity; an in-budget path is retained on cumulative budget failure. Original and decoded coordinates follow zero-based UTF-16/exclusive-end conventions, including existing CRLF canonicalization. See [mapping and failure examples](MIGRATION-v0.6-to-v0.7.md).

Corpus inline diagnostics retain decoded sources and independently checked original-source sidecars. Missing context is a skip/incomplete disposition, not a fabricated syntax error. Syntax verdicts, lexical incompleteness and technical failures remain separate.
