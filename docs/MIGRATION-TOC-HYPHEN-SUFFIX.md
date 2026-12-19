# Migration: a hyphen before the TOC client suffix

This change is part of version 1.1.0 (issue #108). It changes results of `parseToc` in `@wow-addon/toc-parser` and of `selectTocVariant` in `@wow-addon/toc-metadata-adapter`. No types change.

## Why

The game client accepts a hyphen as well as an underscore before the client suffix of a TOC file. In a Classic Era client, AddOns whose only TOC files are named like `Name-Classic.toc` are listed and loaded. The SDK only knew the underscore form.

## What changes

- **`parseToc`** reads `Name-Vanilla.toc` like `Name_Vanilla.toc`, for every client suffix. Before, such a file got `name` `Name-Vanilla`, client `unknown`, client family `unknown` and `tocSuffix` `null`. Now it gets `name` `Name`, client `classic-era`, client family `classic` and `tocSuffix` `Vanilla`. A file name without a known suffix keeps its hyphens, so `My-Addon.toc` still has the name `My-Addon`.
- **`selectTocVariant`** treats `Base-Suffix.toc` as a variant of `Base`, like `Base_Suffix.toc`. Before, it was not a match. If an AddOn has both `Base_Vanilla.toc` and `Base-Vanilla.toc`, and that suffix has the best priority, the result is `ambiguous` (`TOCSEL0003`).

## AddOn names ending in a client suffix (issue #117)

When the file name without `.toc` matches the parent folder, ignoring case,
`parseToc` keeps the full name and returns `tocSuffix: null`. For example,
`Foo-Vanilla/Foo-Vanilla.toc` and `Foo_Classic/Foo_Classic.toc` are base TOCs.
Their client and family stay unknown unless you supply `options.client`.
A policy that includes `null` can now select these files as fallbacks.

An extra suffix still identifies a variant. For example,
`Foo-Vanilla/Foo-Vanilla_Mainline.toc` has name `Foo-Vanilla` and suffix
`Mainline`. Pass the folder as part of the path to distinguish these cases.
With only `Foo-Vanilla.toc`, the parser still returns name `Foo` and suffix `Vanilla`.

## What to check in your code

- **Code that groups TOC files by `metadata.name`** now puts `Name-Vanilla.toc` with `Name.toc` and `Name_Classic.toc`.
- **Code that builds a file name from `tocSuffix`** should not assume an underscore. Keep the original path if you need the file name.
- **Code that treats a `selectTocVariant` result of `no-match` as "use the unsuffixed TOC"** may now get `selected` or `ambiguous` for the same AddOn.
