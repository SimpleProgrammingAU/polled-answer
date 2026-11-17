---
status: accepted
---

# Spec versions are files in `docs/methods/`, and what each one specifies never changes

Every voting method is specified in `docs/methods/`, in files that the API, the engine and anyone in a poll's audience read as they are, years later included, with no git history and no second copy. Its [README](../methods/README.md) says what each file holds.

- **Where things live.** Family pages are in `families/`. Each voting method's catalogue entry and spec versions are in `specs/<method>/`, whose path never names its family, so correcting a voting method's family never moves a spec version. The ballot types are in `ballot-types/` and the tie-break framework in `tie-breaks/`, both versioned. `criteria.md` defines the voting criteria, `datasets.md` lists the golden datasets, and `templates/` holds the templates. Identifiers come from paths.
- **Machine-readable parts are JSON, split by whether a count depends on them.** A voting method's catalogue entry, `method.json`, can be corrected, because nothing in it can change a count: its ballot type and number of winners are fixed from its first spec version, as its identifier is. Each spec version's `<n>.json` holds what a poll freezes, including the versions of the ballot types and the tie-break framework it relies on, so a voting method's identifier and spec version alone say how a poll counts. Each fact is stored once.
- **This follows ADR 0007.** The JSON files' shapes are TypeBox schemas in `packages/api`, and the files hold only values. A poll's parameters are described in a small format of Polled Answer's own, whose shape is one of those schemas, and the API derives from it the JSON Schema that checks a poll's parameter values. A bound that depends on the poll, such as its number of options, is beyond JSON Schema: the API checks it when the poll is created, and the spec version states it, so any other implementation follows it from there, as it follows the counting rules. The format only grows, so no file written for it ever changes meaning.
- **Spec versions** are numbered for each voting method, and every one stays in the tree. One exists once the reviewed change that adds it merges, and not before. Its normative sections never change, and any change to them, whether a fix, a clarification or a change to the official rules it follows, is a new spec version. Its explanatory sections are corrected in place, as catalogue entries and family pages are, because they change no count. The ballot types and the tie-break framework are versioned the same way, and a new version of either comes with a new spec version of each voting method whose counting it changes.
- **A poll freezes under its voting method's newest spec version,** since each older one has been superseded by a fix, a clarification or a change to the official rules. A procedure that someone might choose beside it, such as another jurisdiction's rules, is a separate voting method.

## Considered Options

- **YAML front matter in each spec version**: rejected. YAML guesses types, reading `1.10` as 1.1, which ADRs 0003 and 0006 rule out. It would also put a catalogue entry, which can be corrected, inside a spec version, which can't.
- **A directory for each family, holding its voting methods**: rejected. Correcting a voting method's family would move every spec version it has, which frozen polls and their audiences rely on.
- **One editable method spec for each voting method, with a git tag for each version**: rejected. The API's image has no git history, and anyone checking a poll would have to dig through it for the spec version the poll names.
- **JSON Schema written into each spec version for its parameters**: rejected. It would depart from ADR 0007 by writing schemas outside TypeBox, and it still couldn't say what parameters need, such as "no more than the number of options".
- **A new spec version for every change**: rejected. Two polls would name different spec versions that count identically, which is ADR 0011's argument against one version for every package.
- **Unversioned ballot types and tie-break framework**: rejected. A change to either would change how a poll counts after its rules froze.
- **Unfinished spec versions on `main`, marked as such**: rejected. A state that nothing may name adds a check and nothing else. A voting method can instead have a catalogue entry and no spec version yet.
- **Method specs editable until phase 5, when polls can first name them**: rejected. One rule from the start is simpler than a switch in phase 5, and the process is exercised before it matters.

## Consequences

- The catalogue's first entries bring the TypeBox schemas, and a check in `pnpm check` that each file is valid, each identifier matches its path, each family has a page and each page's heading matches its name.
- The first spec version brings checks that spec versions have no gaps, that the ballot-types and tie-break framework versions each one names exist, that each tie-break point has its heading, that a spec version's normative sections never change, and that a voting method's ballot type and number of winners never change once it has a spec version. Until then, review keeps them.
- From phase 5, the engine keeps counting every spec version, because any deployment's polls may name one.
- Phase 4 decides how the files reach the API's image, such as a generated file with a check that it's current, as `openapi.json` has.
