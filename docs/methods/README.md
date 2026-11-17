# Voting methods

Each voting method Polled Answer counts is specified here before the engine counts it. The engine implements these specs, the education API's `GET /methods` is built from them, and the engine's tests check against their worked examples. [ADR 0012](../adr/0012-spec-versions-are-files-that-never-change.md) records why they're laid out this way, and the [glossary](../../GLOSSARY.md) defines method spec, catalogue entry, spec version and family page.

## Layout

```text
docs/methods/
├── README.md
├── ballot-types/<n>.md      the ballot types, versioned
├── tie-breaks/<n>.md        the tie-break framework, versioned
├── criteria.md              each voting criterion, defined once
├── datasets.md              the golden datasets, and where each comes from
├── templates/
│   ├── family-page.md
│   └── method-spec.md
├── families/
│   ├── <family>.md          a family page
│   └── <family>.json        the family's name
└── specs/
    └── <method>/
        ├── method.json      the voting method's catalogue entry
        ├── <n>.md           spec version n
        └── <n>.json         spec version n's machine-readable parts
```

Phase 2 writes these files. Until a file exists, this README names it without linking to it.

## Identifiers

A family's identifier is its file name, without `.md` or `.json`, and a voting method's is its directory's name, such as `stv-senate`. Both are lowercase kebab-case, and no file repeats them. A poll names a voting method by its identifier, never a family.

An identifier can change until the voting method's first spec version, and is fixed from then on. It's never reused, for a family or a voting method.

## What each file holds

Each fact is stored once. For example, Condorcet-consistent is the Condorcet winner criterion, so a catalogue entry records it among the voting criteria and nowhere else. A page's heading repeats its family's or voting method's name, and a check will keep the two the same.

### A catalogue entry

`specs/<method>/method.json` holds a voting method's name, family and ballot type, whether it elects one winner or several, whether it's proportional, and the voting criteria it passes and fails, each with its sources. Before its first spec version, it also lists the parameters the voting method is expected to take.

A catalogue entry is corrected in place, because nothing in it changes a count. A different ballot type, or a change between one winner and several, makes a separate voting method, so neither differs between spec versions.

### A spec version

`specs/<method>/<n>.md` is spec version `n`. Read with the ballot types and tie-break framework it names, it says exactly how the voting method counts, and it's never written as differences from its family. Each spec version cites the edition of the official rules it follows, where there are any.

`specs/<method>/<n>.json` holds what a poll freezes with it:

- the ballot type's parameters that the voting method fixes, such as whether every preference must be marked;
- the parameters a poll sets, such as the number of seats, in [the parameter format](#the-parameter-format);
- its tie-break points, each defined under a heading in `<n>.md`;
- the versions of the ballot types and the tie-break framework that it relies on.

So a voting method's identifier and spec version alone say how a poll counts. The Markdown explains these values and never repeats them.

### A family page

`families/<family>.md` explains its family's shared idea, for teaching, and never says how a voting method counts. `families/<family>.json` holds the family's name.

### Pages the specs share

- `ballot-types/<n>.md`: each ballot type's shape and parameters, and the validity rules that belong to the ballot type rather than to a voting method. Versioned like a spec.
- `tie-breaks/<n>.md`: how a tie is broken, and how a spec declares its tie-break points. Versioned like a spec.
- `criteria.md`: each voting criterion that a catalogue entry names, defined once. Not versioned, since a voting criterion never changes a count.
- `datasets.md`: each golden dataset, where it comes from and its terms of use. Not versioned. The datasets themselves stay outside `docs/`.
- `templates/`: the family-page and method-spec templates.

## The parameter format

A poll's parameters are described in a small format of Polled Answer's own, rather than in JSON Schema. Its shape is a TypeBox schema in [`packages/api`](../../packages/api), as [ADR 0007](../adr/0007-json-schema-as-source-of-truth.md) has it, and the API derives from it the JSON Schema that checks a poll's parameter values.

Each parameter has a kind, from a closed list. A kind can bound a value by something about the poll, such as its number of options, which JSON Schema can't say. Every number is an integer ([ADR 0003](../adr/0003-exact-arithmetic-in-counting.md)).

The format only grows. A new kind, or a new optional field, can be added, but nothing changes what an existing kind or field means, because a spec version's `<n>.json` never changes.

### Kinds

None yet. The first specs add the kinds they need, each with an example here.

## Spec versions

A voting method's spec versions are numbered 1, 2, 3 and so on, with no gaps, and every one stays here. A spec version exists once the reviewed change that adds it merges. There are no drafts, so a voting method can have a catalogue entry and no spec version yet, and then no poll can name it.

A poll's rules, when they freeze, name its voting method's newest spec version.

### What never changes

A spec version's sections are either normative or explanatory, and the method-spec template marks each.

- **Normative** sections never change: ballot validity, counting rules, tie-break points and parameters, with all of `<n>.json`. Any change to one is a new spec version, whether it's a fix, a clarification, an addition, an amendment to the official rules it follows, or a newer version of the ballot types or the tie-break framework.
- **Explanatory** sections are corrected in place: explanations and worked examples. Where a worked example disagrees with the normative sections, they win.

Catalogue entries, family pages, `criteria.md` and `datasets.md` are corrected in place too, and so is a link whose target has moved.

The ballot types and the tie-break framework are versioned the same way: normative sections never change, and a change to one is a new version.

### A new spec version, or a new voting method

A change to how a voting method counts is a new spec version when it corrects or completes the same procedure, or follows an amendment to the official rules it's based on. It's a separate voting method when someone might choose it beside the old one, such as another jurisdiction's rules, or when it changes the ballot type or the number of winners. Anything that only sizes the poll, such as the number of seats, is a parameter.

### Making a spec version

1. One commit copies `<n>.md` and `<n>.json` to `<n+1>.md` and `<n+1>.json`, unchanged.
2. The next commit makes the changes, adds a "Changes from version n" section to `<n+1>.md`, and adds a note to `<n>.md` that version `n+1` supersedes it.

Review then sees the changes as an ordinary diff.
