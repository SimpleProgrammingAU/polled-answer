---
status: accepted
---

# Spec versions are files in `docs/methods/`, and what each one specifies never changes

Every voting method is specified in `docs/methods/`, in files that the API, the engine and an auditor all read as they are, with no git history and no second copy.

- **Layout.** A family page is `docs/methods/families/<family>.md`, and a voting method's files are in `docs/methods/specs/<method>/`, whose path never names its family, so correcting a voting method's family never moves its spec. The ballot types and the tie-break framework are `docs/methods/ballot-types/<n>.md` and `docs/methods/tie-breaks/<n>.md`. A family's or voting method's identifier is its file or directory name, in lowercase kebab-case. It can change until the voting method's first spec version, then never, and it's never reused.
- **Machine-readable parts are JSON.** A voting method's `method.json` is its catalogue entry: its name, family and ballot type, whether it elects one winner or several, whether it's proportional, and the voting criteria it passes and fails, each with its sources. `families/<family>.json` holds a family's name. Each spec version's `<n>.json` holds what a poll freezes: the ballot type's parameters that the voting method fixes, the parameters a poll sets, the voting method's tie-break points, and the versions of the ballot types and the tie-break framework that it relies on. Each fact is stored once, and the Markdown explains these values without repeating them.
- **Their shapes are TypeBox schemas in `packages/api`, following ADR 0007.** The files hold values, and the schemas hold their shapes. A poll's parameters are described in a small format of Polled Answer's own, whose shape is one of those schemas, and the API derives from it the JSON Schema that checks a poll's parameter values. The format only grows: it gains kinds and optional fields, but never changes what a file written for it means.
- **Spec versions** are numbered 1, 2, 3 and so on for each voting method, with no gaps, as `<n>.md` with `<n>.json`, and every one stays in the tree. A spec version exists once the reviewed change that adds it merges, so there are no drafts. From then on, its normative sections never change: ballot validity, counting rules, tie-break points and parameters. Any change to them is a new spec version, whether it's a fix, a clarification, an addition or an amendment to the official rules it follows. Its explanatory sections, the explanations and worked examples, are corrected in place, and so are catalogue entries, family pages and the pages that define voting criteria and list datasets, because none of them changes a count. Where a worked example disagrees with the normative sections, they win. The ballot types and the tie-break framework are versioned the same way.
- **A poll freezes under its voting method's newest spec version.** An older one has a known error. A procedure that someone might choose beside it, such as another jurisdiction's rules, is a separate voting method.

## Considered Options

- **YAML front matter in each spec**: rejected. YAML guesses types, reading `1.10` as 1.1, which ADRs 0003 and 0006 rule out. It would also put a catalogue entry, which can be corrected, inside a spec version, which can't.
- **A directory for each family, holding its voting methods**: rejected. Correcting a voting method's family would move every spec version it has, which auditors and frozen polls rely on.
- **One editable spec for each voting method, with a git tag for each version**: rejected. The API's image has no git history, and an auditor would have to dig through it for the spec version a poll names.
- **JSON Schema written into each spec for its parameters**: rejected. It would depart from ADR 0007 by writing schemas outside TypeBox, and it can't say what parameters need, such as "no more than the number of options".
- **A new spec version for every change**: rejected. Two polls would name different spec versions that count identically, which is ADR 0011's argument against one version for every package.
- **Unversioned ballot types and tie-break framework**: rejected. A change to either would change how a poll counts after its rules froze.
- **Drafts on `main`, marked as such**: rejected. A state that nothing may name adds a check and nothing else. A voting method can instead have a catalogue entry and no spec version yet.
- **Specs editable until phase 5, when polls can first name them**: rejected. One rule from the start is simpler than a switch in phase 5, and the process is exercised before it matters.

## Consequences

- The catalogue's first entries bring the TypeBox schemas, and a check in `pnpm check` that each file is valid, each identifier matches its path, each family has a page and each page's heading matches its name.
- The first spec version brings checks that spec versions have no gaps, that the ballot-types and tie-break framework versions each one names exist, that each tie-break point has its heading, and that an approved spec version's normative sections never change. Until then, review keeps them.
- From phase 5, the engine keeps counting every spec version, because any deployment's polls may name one.
- Phase 4 decides how the files reach the API's image, such as a generated file with a check that it's current, as `openapi.json` has.
