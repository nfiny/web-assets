# Integration icons and logos

Marks for business systems that data can be loaded from or to. Served from
`https://assets.nfiny.com/images/integrations/`.

This repository is public. Keep it to brand assets and generic descriptions.

## Layout

```
index.json        one entry per system
<slug>/icon.svg   square, for table rows (16-20px)
<slug>/logo.svg   wordmark or symbol and wordmark, for larger panels (about 28px high)
check.mjs         verifies the files against index.json
```

Some owners publish no vector file that could be sourced. Those are `icon.png`
(96 x 96) or `logo.png` (at least 56px high). Always read the path from
`index.json` rather than assuming `.svg`.

## index.json

| Field | Meaning |
| --- | --- |
| `slug`, `name`, `category` | identifier (also the folder name), display name, group |
| `aliases` | lower-case words or phrases that point to this system in a name or description |
| `matchWholeWord` | match aliases only where no letter or digit touches either end |
| `logoIsMarkOnly` | the logo is a symbol with no name in it, so print `name` beside it |
| `icon`, `logo` | paths relative to this folder |
| `source`, `sourceUrl` | where the logo came from |
| `iconSource`, `iconSourceUrl` | where the icon came from, when that differs |
| `licenceNote` | licence of the file and anything changed |

When matching text, lower-case it first and let the longest matching alias win
("dynamics 365 business central" is Business Central, not Dynamics 365). Short or
everyday words are deliberately left as exact phrases, so `sage`, `square`,
`box`, `slack`, `deputy` and `monday` do not match on their own.

## Adding a system

1. Get the current mark, preferring the owner's press or brand page, then the
   owner's website, then an open collection (Simple Icons, gilbarbara/logos,
   Devicon, Wikimedia Commons). Never redraw or guess a logo.
2. Save it as `<slug>/icon.svg` and `<slug>/logo.svg`:
   - a `viewBox`, no `width` or `height` needed; the icon's viewBox is square,
     with the mark centred and about 4% padding on each side;
   - no scripts, event handlers, external references, embedded images,
     `<foreignObject>` or editor metadata;
   - every `id` and class starts with `<slug>-` (use `<slug>-icon-` and
     `<slug>-logo-`), so inlined files cannot clash;
   - under 20 KB; `npx svgo` does most of this.
3. Add the entry to `index.json`, with the exact source URL.
4. Run `node images/integrations/check.mjs` and look at the result at 20px on
   white.

The `sftp` and `csv` glyphs are generic drawings made for this repository.

## Trademarks

Names and logos belong to their owners. They appear here only to identify the
system a piece of data comes from or goes to. That does not imply any
partnership, endorsement or affiliation. Follow each owner's brand guidelines:
do not recolour, stretch or combine a mark, and remove it if the owner asks. A
CC0 or public domain note covers the copyright in a drawing only, never the
trademark. Where `licenceNote` says no licence is granted, check the owner's
brand terms before using the mark anywhere beyond identifying the system.
