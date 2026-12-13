# Migration: the Forever and Camelot TOC client suffixes

This change is in the next minor version after 1.0.0 (issue #110). It changes results of `parseToc` in `@wow-addon/toc-parser` and of `selectTocVariant` in `@wow-addon/toc-metadata-adapter`. No types change.

## Why

The wiki's TOC format page lists `_Forever` and `_Camelot` as the client suffixes of the Forever game type, which is in the `mainline` family. The SDK did not know them.

## What changes

- **`parseToc`** reads `Name_Forever.toc` and `Name_Camelot.toc` (and the hyphen forms) as client-specific TOCs. Before, such a file got `name` `Name_Forever`, client `unknown`, client family `unknown` and `tocSuffix` `null`. Now it gets `name` `Name`, client family `mainline` and `tocSuffix` `Forever` or `Camelot`. The client stays `unknown`: Forever is its own client with its own interface number, and `WoWClient` has no value for it, so the SDK does not call it `retail`.
- **`selectTocVariant`** treats `Base_Forever.toc` and `Base_Camelot.toc` as variants of `Base`. Before, they were not a match. Which one wins still depends only on the priority list you supply.

## What to check in your code

- **Code that groups TOC files by `metadata.name`** now puts `Name_Forever.toc` with `Name.toc` and `Name_Mainline.toc`.
- **Code that reads `clientFamily` `mainline` as "retail"** should also check `client`, which is `unknown` for these files.
- **Code that treats a `selectTocVariant` result of `no-match` as "use the unsuffixed TOC"** may now get `selected` or `ambiguous` for the same AddOn.
