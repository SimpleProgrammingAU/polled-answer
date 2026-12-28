# Voting methods

Each voting method Polled Answer counts is specified here before the engine counts it. The engine implements these method specs, the education API's `GET /methods` is built from them, and the engine's tests check against their worked examples. [ADR 0012](../adr/0012-what-a-spec-version-specifies-never-changes.md) records why they're laid out this way, and the [glossary](../../GLOSSARY.md) defines method spec, catalogue entry, spec version, family page and voting criterion.

## Layout

```text
docs/methods/
├── README.md
├── ballot-types/
│   ├── <n>.md               the ballot types, versioned
│   └── <n>.json             the parameters, and each ballot type's identifier and name
├── tie-breaks/
│   ├── <n>.md               the tie-break framework, versioned
│   └── <n>.json             its machine-readable parts, once a version needs any
├── criteria.md              each voting criterion, defined once
├── cross-checks.md          the independent implementations each spec version is cross-checked against
├── datasets.md              the golden datasets, and where each comes from
├── references.json          every work the method specs cite, each once
├── references.md            the same works in APA 7 style, written from references.json
├── templates/
│   ├── family-page.md
│   └── spec-version.md
├── families/
│   ├── <family>.md          a family page
│   └── <family>.json        the family's name
├── scenarios/
│   └── <scenario>.json      a scenario: its ballots, what it shows and what they elect
└── specs/
    └── <method>/
        ├── method.json      the voting method's catalogue entry
        ├── <n>.md           spec version n
        └── <n>.json         spec version n's machine-readable parts
```

Phase 2 writes these files. Until a file exists, this README names it without linking to it.

## Identifiers

A family's identifier is its file name, without `.md` or `.json`, as a scenario's is, and a voting method's is its directory's name, such as `au-stv-senate`. A ballot type's comes from the version of the ballot types that defines it, which lists it in its `<n>.json`. A voting criterion's is the id GitHub gives its `##` heading in `criteria.md`, so `## Condorcet winner criterion` gives `condorcet-winner-criterion`. A reference's is the id GitHub gives its heading in `references.md`, such as `zwicker-2016` for `## Zwicker (2016)`, and its `id` in `references.json` repeats it. A golden dataset's is likewise the id GitHub gives its `##` heading in `datasets.md`, such as `burlington-mayoral-election-2009`. So a page links to any of these three by its identifier, as `criteria.md#condorcet-winner-criterion`, `references.md#zwicker-2016` or `datasets.md#burlington-mayoral-election-2009`. A tie-break point's is likewise the id GitHub gives its `###` heading in its spec version's page, such as `tie-for-first` for `### Tie for first`. None of these headings gives itself an id with `{#…}`, which GitHub doesn't honour. Every identifier is lowercase kebab-case, except a parameter's, which is camelCase because it's a field in a poll's parameter values ([API conventions](../api-conventions.md#resources-and-fields)). A file never repeats its own identifier, but other files refer to it, as a catalogue entry names its family. A poll names a voting method by its identifier, never a family.

A voting method that follows one jurisdiction's official rules starts its identifier with that jurisdiction's code, in lowercase: the ISO 3166-1 code for a country's rules, such as `au-stv-senate` for the Australian Senate's, and the ISO 3166-2 code for a state's or a territory's, such as `au-tas-hare-clark` for Tasmania's. Another jurisdiction's rules make another voting method beside it. A voting method that follows no one jurisdiction's rules, such as `schulze`, has no code.

A voting method's identifier is fixed from its first spec version, because polls name it, and so is its ballot type's. A golden dataset's is fixed once a spec version names it, because what that spec version names never changes. A scenario's is fixed once it's merged, because lessons link to it. A family's, a voting criterion's or a reference's can change, since nothing a poll freezes names a family or a voting criterion, and a spec version's citation follows a renamed reference ([References](#references)). Renaming a family or a voting criterion does break the link to it in every API release already made ([The catalogue the API serves](#the-catalogue-the-api-serves)): a family's leads to no page, and a voting criterion's opens `criteria.md` at its top. No identifier is ever reused, apart from a reference's: when another work by the same authors in the same year moves the letter after its year on, its identifier passes to another work, and everything that cited it follows it to its new one.

## What each file holds

Each fact is stored once. For example, Condorcet-consistent is the Condorcet winner criterion, so a catalogue entry records it among the voting criteria and nowhere else. A page's heading repeats its family's, voting method's or ballot type's name, and a check keeps the two the same.

`pnpm check:methods` is that check. Each JSON file matches its TypeBox schema in [`method-files.ts`](../../packages/api/src/method-files.ts), and everything a file names exists. So far it covers:

- **The ballot types**, whose directory holds only each version's `<n>.json` and `<n>.md`, and every version has both. Versions are numbered from 1 with no gaps, as every versioned page's are, and each page's title is `Ballot types, version <n>`, followed directly by its first section, with no other `#` heading after it. `<n>.json` defines each parameter once, and each ballot type names the parameters it takes, all of them defined there. No two ballot types share an identifier or a name, and every parameter is taken by a ballot type. `<n>.md` has a `##` heading for each ballot type's name, in the order `<n>.json` lists them.
- **The tie-break framework**, whose directory holds only each version's `<n>.md`, titled `Tie-break framework, version <n>`, until a version needs a `<n>.json`.
- **The templates**: `templates/` holds only the two templates.
- **The families**, whose directory holds only each family's `<family>.json` and `<family>.md`, and every family has both. The page's title, its first heading, is the name the JSON gives. No two families share a name, and every family has a voting method.
- **The voting criteria**: the id GitHub gives each `##` heading in `criteria.md` is lowercase kebab-case, no heading gives itself an id with `{#…}`, and no two criteria share a heading.
- **The golden datasets**: `datasets.md`'s `##` headings follow the same rules as `criteria.md`'s. Once a merged spec version links a golden dataset from a normative section, as `datasets.md#<id>`, whether the link gives its target or refers to a definition elsewhere on the page, it always names that golden dataset, and what that golden dataset holds never changes: its section is still there, under the same heading, with the same Files, Conversion and Expected result parts. Each part runs from its label in bold to the next part's, such as **Notes.**, which are corrected in place, and a label given twice adds to its part. They're compared with Git's copy where the branch left the main branch, as normative sections are, so a file's new URL or a line wrapped differently changes nothing.
- **The reference list**: no two references share an identifier or a heading, each reference's identifier is its heading's id, and `references.md` is exactly the page `pnpm gen:references` writes from `references.json`. A catalogue entry or a scenario cites each reference, or a page in `docs/` links to it, as the link rules read a link. Once a merged spec version cites a reference from a normative section, as `references.md#<id>`, whether the link gives its target or refers to a definition elsewhere on the page, it always cites that reference, compared with Git's copy where the branch left the main branch. The citation follows its reference to whichever identifier holds the entry the reference had there, apart from its `id`. When none does, the reference keeps its identifier, as one corrected in place does, unless that identifier is gone or holds another reference's entry from there. No other citation that a catalogue entry, a scenario or a page in `docs/` made there still cites a reference by an identifier that has passed to another work since, unless it cites the reference by its new identifier too, and no reference's entry has changed while another work by the same authors in the same year was added or removed. Both lists, and the catalogue entries and scenarios there, are read without today's schema, so a change to the schema doesn't stop the comparison.
- **The catalogue**: each directory in `specs/` holds its catalogue entry, `method.json`, and its spec versions. The family, ballot type, voting criteria and references that the entry names exist. Until its first spec version, it lists its expected parameters, none of them one its ballot type takes already, and from then on it lists none. No two voting methods share a name.
- **The spec versions**: each `<n>.md` has its `<n>.json`, and its title is its voting method's name and number, as `Plurality, spec version 1`, followed directly by its first section. The versions of the ballot types and the tie-break framework that `<n>.json` names exist, the first defines its voting method's ballot type, and none of its parameters is one that ballot type takes. Each parameter it fixes is one that ballot type takes, not one of its own, at a value of the parameter's kind that suits every poll. Each tie-break point it declares has its `###` heading under `## Tie-break points`, in a normative section, and each `###` there is a tie-break point it declares, with no `{#…}`. The newest spec version links each voting criterion its catalogue entry lists. No normative section cites a footnote.
- **The scenarios**, whose directory holds only each scenario's `<scenario>.json`. No two ballot sets of a scenario share an identifier. Each of them writes each different ballot once. The references, golden dataset and spec versions a scenario names exist, and the voting methods that count a ballot set all count the same ballot type. Each merged scenario is still there, with the same ballot sets, and none of those has changed its options, lot order or ballots, compared with Git's copy where the branch left the main branch. [A scenario](#a-scenario) says why.
- **What the API serves**, once nothing here breaks the rules above: `packages/api/catalogue.json` is what `pnpm gen:catalogue` writes from these files, and `packages/api/scenarios.json` what `pnpm gen:scenarios` does, as [The catalogue the API serves](#the-catalogue-the-api-serves) and [The scenarios the API serves](#the-scenarios-the-api-serves) say.
- **What never changes**, compared with Git's copy where the branch left the main branch, `origin/main`, or `main` when there's no `origin`. Each merged version's files are still there, with the same normative sections, compared as [What never changes](#what-never-changes) says, and its JSON holds the same values. A voting method that had a spec version there still counts the same ballot type, and still elects one or several. Without a main branch to compare with, the check fails.

It grows to cover each kind of file as the first one arrives. Lint checks every JSON file here too, so that every reader reads the same thing. None holds a key twice: `JSON.parse` keeps the last, and another language's parser may keep the first. And none starts with a byte-order mark, which some parsers fail on, `JSON.parse` among them.

The engine doesn't read these files. Whoever calls it passes it the values it needs.

### A catalogue entry

`specs/<method>/method.json` holds:

- `name`: the voting method's name, which its spec versions' titles repeat;
- `family` and `ballotType`: the identifiers of its family and of the ballot type it counts;
- `elects`: `"one"` when it fills one seat, and `"several"` when it fills more. Under a party-list method, one option can win several seats;
- `proportional`, only when it elects several: whether it's proportional, as `value`, with its `sources`. A voting method is proportional when every group of voters large enough to fill a share of the seats, who back the same options above the others, wins about that share. Each verdict is its sources', since they differ on how near is near enough;
- `criteria`: the voting criteria it passes and fails, each as its `criterion`'s identifier, whether it `passes`, and its `sources`. A criterion that's only for voting methods that elect one, or only for those that elect several, says so in the first paragraph of its section in `criteria.md`, as `_For voting methods that elect one._` or `_For voting methods that elect several._`, and the check rejects an entry for the other kind that lists it. Condorcet-consistent is the Condorcet winner criterion, which is only for voting methods that elect one;
- `expectedParameters`, before its first spec version: the parameters it's expected to add to its ballot type's, in [the parameter format](#the-parameter-format), such as the number of seats. A poll sets each of its ballot type's parameters that a spec version doesn't fix, so those aren't listed again.

Each source is a citation: the identifier of a `reference` in the [reference list](#references), and `at`, where in the work the claim is made, in APA's forms, such as `p. 52`, `pp. 52–53`, `Section 4.2` or `Table 3`, when it's made in one place.

```json
{
	"name": "Meek STV",
	"family": "stv",
	"ballotType": "ranked",
	"elects": "several",
	"proportional": {
		"value": true,
		"sources": [
			{ "reference": "woodall-1994", "at": "Sections 1 and 4" },
			{ "reference": "tideman-1995" }
		]
	},
	"criteria": [
		{
			"criterion": "droop-proportionality-criterion",
			"passes": true,
			"sources": [
				{ "reference": "woodall-1994", "at": "Sections 1 and 4" },
				{ "reference": "janson-2018", "at": "p. 3" }
			]
		}
	],
	"expectedParameters": [{ "id": "seats", "name": "Seats", "kind": "size" }]
}
```

A catalogue entry describes the voting method as its newest spec version counts. The change that adds its first spec version moves its expected parameters into `1.json`, and removes `expectedParameters`.

A catalogue entry is corrected in place, because nothing in it can change a count. Its ballot type, and whether it elects one winner or several, are fixed from the voting method's first spec version, as its identifier is: a change to either makes a separate voting method.

### A spec version

`specs/<method>/<n>.md` is spec version `n`. Read with the ballot types and tie-break framework it names, it says exactly how the voting method counts, and it's never written as differences from its family. Where official rules exist, it cites the edition it follows.

`specs/<method>/<n>.json` holds what a poll freezes with it:

- `ballotTypesVersion` and `tieBreaksVersion`: the versions of the ballot types and the tie-break framework that it relies on;
- `parameters`: the parameters a poll sets besides its ballot type's, such as the number of seats, in [the parameter format](#the-parameter-format);
- `fixedParameters`, when it fixes any of its ballot type's parameters: the value it fixes each one at, by the parameter's identifier, in the form a poll's value takes, such as `{ "equalRankings": false }`. Every poll counted under it takes that value, so the value suits every poll, whatever its number of options: a fixed `count` whose `max` is a number has a `min` no greater, never `"all"`. A poll sets each of the ballot type's parameters that isn't here;
- `tieBreakPoints`: its tie-break points, each as `{ "id": … }`, defined under its `###` heading in `<n>.md`'s `## Tie-break points` section ([tie-break framework version 1](tie-breaks/1.md#tie-break-points)).

A spec version can also narrow one of its ballot type's parameters rather than fix it, such as requiring a scale that starts at 0, and leave the poll to choose within that. That's a separate job from fixing one, and no spec version narrows a parameter yet, so the first that does adds a field of its own for it.

So a voting method's identifier and spec version alone say how a poll counts. The Markdown explains these values and never repeats them. [Plurality's spec version 1](specs/plurality/1.md), with [its JSON](specs/plurality/1.json), is the first, written from [the spec-version template](templates/spec-version.md).

### A family page

`families/<family>.md` explains its family's shared idea, for teaching, and never says how a voting method counts. It follows [the family-page template](templates/family-page.md), as [Plurality voting's](families/plurality.md) does. The other families' pages move to it as their voting methods' first spec versions are written. `families/<family>.json` holds the family's name, which the page's title repeats, as `{ "name": "Single transferable vote" }`.

### A scenario

`scenarios/<scenario>.json` is a [scenario](../../GLOSSARY.md): ballots that show a phenomenon of voting methods, such as the spoiler effect. It holds:

- `name`: its name;
- `scene`, once it's written: who's voting and on what, in a sentence or two, to read before the ballots are counted, so it gives nothing away of what the scenario shows;
- `shows`: what it shows, in a sentence;
- `explanation`: how its ballots show it, in a paragraph of plain text, since the API serves it to be read as it is;
- `sources`: the works that describe what it shows, or that its ballots come from, cited as a catalogue entry cites them;
- `dataset`, when its ballots are a [golden dataset](datasets.md)'s: which one, where the original is, who to credit, the licence, with any notice it asks every copy to carry, and how the ballots here differ from the original. A golden dataset whose terms don't clearly allow it to be redistributed is never a scenario;
- `ballotSets`: one or more ballot sets. A scenario has several when the phenomenon is the difference between them, such as one poll with an option and one without it.

Each ballot set has an `id`, a `description`, its `options` and its `lotOrder`, and then:

- `ballots`: each different ballot, once, with how many there are of it, as `{ "count": 5, "ballot": ["Zoo", "Museum"] }`;
- `counts`: the rules to count the ballots under, each with the options it `elected`. [The scenarios' tests](../../scripts/scenarios.spec.ts) count every one, and check that the scenario shows what it says. When the ballots are a golden dataset's, its [golden test](../../CONTRIBUTING.md#golden-tests) checks that they're what it gives.

These choices hold for every scenario:

- **Its voting methods** are every one the engine counts that elects one option and can count the ballots. One whose winner depends on the lot order is left out, unless that's what the scenario shows.
- **Plurality** counts only ballots written for a scenario, since the voters' [single-choice ballots](ballot-types/1.md#a-ranked-ballot-as-a-single-choice) are then known. A real election's ranked ballots are never converted for it.
- **The options of ballots written for it** are everyday things rather than `alice` and `bob`, so that a reader can see why voters prefer what they do. When their numbers come from a cited work, the explanation says that only the options' names differ. A real election's keep the names they had.

A scenario's identifier, which its file's name gives, never changes once it's merged, and neither does any ballot set's identifier, options, lot order or ballots, since lessons link to them and quote their numbers. Nor is any of them removed. Other ballots make another scenario. The rest is corrected in place, such as an explanation, or the counts, which can gain a voting method or move to a newer spec version.

### Pages the method specs share

- `ballot-types/<n>.md`: each ballot type's shape and parameters, and the validity rules that belong to the ballot type rather than to a voting method. Versioned as spec versions are, always with a `<n>.json` beside it that defines the parameters and lists each ballot type's identifier, name and the parameters it takes. [Version 1](ballot-types/1.md) defines single choice, multi-choice, ranked, scored and graded.
- `tie-breaks/<n>.md`: how a tie is broken, and how a spec version declares its tie-break points. Versioned as spec versions are, with a `<n>.json` beside it once a version needs one. [Version 1](tie-breaks/1.md) breaks whatever a spec version's own rules leave by a lot order, drawn from a seed fixed before the poll opens.
- [`criteria.md`](criteria.md): each voting criterion that a catalogue entry names, defined once. Not versioned, since a voting criterion never changes a count.
- [`references.json`](references.json) and [`references.md`](references.md): every work that a method spec, catalogue entry or scenario cites, as the next section says. Not versioned.
- [`datasets.md`](datasets.md): each golden dataset, where it comes from, its terms of use, how its ballots are converted and its expected result. Not versioned, though what each golden dataset holds never changes, as the page says. The datasets themselves stay outside `docs/`.
- [`cross-checks.md`](cross-checks.md): the independent implementation that each counted spec version is cross-checked against, what's compared, and each difference in their rules that the comparison allows for. Not versioned, since it follows the spec versions the engine counts. The cross-checks themselves are in the engine.
- `templates/`: the [family-page](templates/family-page.md) and [spec-version](templates/spec-version.md) templates.

### References

`references.json` lists every work that a method spec, catalogue entry or scenario cites, each once, in fields modelled on [CSL-JSON](https://github.com/citation-style-language/schema), the format that reference managers such as Zotero use, with its field names in camelCase as the API's are. [`method-files.ts`](../../packages/api/src/method-files.ts) has their schema. Each reference has an `id`, which entries cite and pages link to, and a `type`, which says what other fields it has:

| `type`        | Required fields                                                                          | Optional fields                 |
| ------------- | ---------------------------------------------------------------------------------------- | ------------------------------- |
| `article`     | `authors`, `year`, `title`, `containerTitle` (the journal), `pages`                      | `volume`, `issue`, `doi`, `url` |
| `chapter`     | `authors`, `year`, `title`, `editors`, `containerTitle` (the book), `pages`, `publisher` | `edition`, `doi`, `url`         |
| `book`        | `authors`, `year`, `title`, `publisher`                                                  | `edition`, `doi`, `url`         |
| `legislation` | `title`, with its year, `jurisdiction`, `url`                                            | `version`                       |
| `webpage`     | `title`, `publisher` (the website, or the organisation that publishes it), `url`         | `authors`, `year`, `accessed`   |

A person is `{ "family", "given" }`, without `given` for someone known by one name. A webpage that names no authors has its publisher as its author. Another type is added when a work needs one.

`pnpm gen:references` writes `references.md` from the list, in APA 7 style. Each reference sits under a heading that cites it, such as `## Zwicker (2016)`, in APA's order, and two works by the same authors in the same year are `2016a` and `2016b`. An Act's heading gives its version too, if it cites one. A page cites a work by linking to its heading, as `references.md#zwicker-2016`, and the check requires each reference's `id` to be its heading's id, so a second work by the same authors in the same year renames the first: `zwicker-2016` becomes `zwicker-2016a`, in every citation too. APA tells works by different authors who share a heading apart with initials or more of their names, which `pnpm gen:references` doesn't write yet, so the check fails on them. Change the list, never the page: the check fails when the page isn't what the list gives.

A reference is corrected in place only to fix how it's written. A different edition or version of a work is a different reference, with its own identifier. A spec version that cites the edition of the official rules it follows never changes, so neither may what its citation leads to: a merged spec version's normative sections always cite the same references. When another work by the same authors in the same year changes the letter after a reference's year, a citation in a normative section follows the reference to its new identifier by its entry, which mustn't change at the same time, and keeps its own text, which never changes. Otherwise a reference that a normative section cites keeps its identifier, so a correction that would change it, to an author's name or the year, isn't made: the citation's text, which gives them, never changes either.

A letter's move passes an identifier to another work. If `doe-2020a` is _Alpha_ and `doe-2020b` is _Charlie_, adding _Bravo_ by the same author in the same year moves _Charlie_'s letter on: _Bravo_ becomes `doe-2020b`, and _Charlie_ `doe-2020c`. Removing a work moves the letters after it back. So every catalogue entry, scenario and page in `docs/` that cited the reference follows it to its new identifier, as a normative section's citation does, and the check fails on one that still cites `doe-2020b` but not `doe-2020c`. It compares each catalogue entry, scenario and page with its copy where the branch left the main branch as a whole, so one that cites both is taken to cite _Bravo_ too, and so is one that cites `doe-2020b` because it followed another work there, no longer citing that work's old identifier. To cite _Bravo_ in place of _Charlie_, change the citation in a later branch, once the move has merged. A reference whose entry changes as its letter moves can't be followed, so its entry mustn't change at the same time: the check fails on a reference whose entry has changed while another work by the same authors in the same year was added or removed, even when its own letter stayed. Only what each catalogue entry, scenario and page cited where the branch left the main branch is compared, so a citation added on the branch, in a new catalogue entry, scenario or page or one that was there, isn't. One written on another branch against the old letters isn't caught once that branch merges the main branch in.

### The catalogue the API serves

`GET /v1/methods` lists every voting method here, from [`packages/api/catalogue.json`](../../packages/api/catalogue.json). `pnpm gen:catalogue` writes that file from these, so the API's image needs nothing from `docs/`. Change these files, never that one, then run it. `pnpm check:methods` fails when the two differ.

Each voting method there is its catalogue entry and its spec versions together, with the names and references that they give only by identifier written out:

- its family, ballot type and voting criteria have their names beside their identifiers;
- each source has its reference in APA 7 style, as plain text, and where to read it;
- each spec version lists the parameters a poll sets, which are its ballot type's, less those it fixes, then its own;
- its family, ballot type, voting criteria and spec versions each have a `url`, the page or section here that's about it. A ballot type's is in the newest version of the ballot types that defines it, as its name is.

Each of these links leads to the page on GitHub's `main`, whichever deployment serves it, so that its reader gets every correction to its explanations. A spec version's page, and a ballot types version's, is safe to link to there, since it stays where it is and its normative sections never change ([What never changes](#what-never-changes)). A link to a release's tag would never break, but it would show old explanations until the next release.

The catalogue leaves out `expectedParameters`, which only plan a first spec version, and each spec version's tie-break points and the versions of the pages it relies on. It doesn't say which spec versions the engine counts either. The API adds that as it starts, from the engine it runs with. [`catalogue.ts`](../../packages/api/src/catalogue.ts) has the schemas.

### The scenarios the API serves

`GET /v1/scenarios` lists the [scenarios](#a-scenario), and `GET /v1/scenarios/{scenarioId}` gives one in full, from [`packages/api/scenarios.json`](../../packages/api/scenarios.json). `pnpm gen:scenarios` writes that file from `scenarios/`, with each source's reference written out as the catalogue's are. Change the files in `scenarios/`, never that one, then run it. `pnpm check:methods` fails when the two differ.

The file writes each different ballot once, as `scenarios/` does, and the API writes them all out as it starts. Each ballot set it serves has a `comparison`, which is what `POST /v1/compare` takes, and `counts`, which says what each voting method elects. [`scenario.ts`](../../packages/api/src/scenario.ts) has the schemas.

## The parameter format

A poll's parameters are described in a small format of Polled Answer's own, rather than in JSON Schema. Its parts are TypeBox schemas, as [ADR 0007](../adr/0007-json-schema-as-source-of-truth.md) has it. [`parameter-format.ts`](../../packages/api/src/parameter-format.ts) has the kinds and the form of each one's values, from which the API derives the JSON Schema that checks a poll's parameter values, and [`method-files.ts`](../../packages/api/src/method-files.ts) has the shape of a parameter.

Each parameter has an identifier, a name and a kind, from a closed list. A kind says what values the parameter takes:

| Kind      | A value                      | Its rules                                                                                                                                                                                                                                                |
| --------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boolean` | `true`                       | `true` or `false`.                                                                                                                                                                                                                                       |
| `count`   | `{ "min": 1, "max": "all" }` | How many of the poll's options. `min` and `max` are each a safe integer of at least 1, or `"all"`, the number of options. An integer larger than the number of options stands for the number of options, and read that way, `min` is no more than `max`. |
| `range`   | `{ "min": 0, "max": 5 }`     | Two safe integers, with `min` less than `max`.                                                                                                                                                                                                           |
| `labels`  | `["Good", "Fair", "Poor"]`   | Two or more strings, all different and none empty, in an order that the parameter gives a meaning to.                                                                                                                                                    |
| `size`    | `3`                          | A safe integer of at least 1, such as a number of seats. Unlike `count`, it isn't bounded by the poll's number of options, since a party-list method can fill more seats than it has options.                                                            |

[Ballot types version 1](ballot-types/1.md) added the first four, and the catalogue added `size` for the voting methods that elect several. Later pages add kinds as they need them, each with an example here. A kind has no fields of its own yet, so a parameter's kind alone says what values it takes. A spec version can fix one of its ballot type's parameters at one of those values, or narrow them, as [A spec version](#a-spec-version) says.

A kind can bound a value by something about the poll, as `count` does by its number of options, which JSON Schema can't say. The page that defines the parameter states the bound in its normative sections, so any other implementation follows it from there. The API checks it whenever a Draft poll's rules change, and again when they freeze, against the spec version they freeze under. Every number is an integer ([ADR 0006](../adr/0006-canonical-json-records.md)).

The format only grows. A new kind, or a new optional field, can be added, but nothing changes what an existing kind or field means, because a versioned page's `<n>.json` never changes.

## Spec versions

A voting method's spec versions are numbered 1, 2, 3 and so on, with no gaps, and every one stays here. A spec version exists once the reviewed change that adds it merges, and not before. So a voting method can have a catalogue entry and no spec version yet, and then no poll can name it.

A poll's rules, when they freeze, name the newest spec version of its voting method that its deployment's engine counts. Each older one has been superseded by a fix, a clarification or a change to the official rules. A spec version can merge before any engine counts it, so the specs still come first. Tests and the education API's sandbox may count under any spec version.

### What never changes

A spec version's sections are either normative or explanatory. Its sections are its `##` headings and those below them, and its title is followed directly by its first section. Each section is normative unless it starts with the paragraph `_This section is explanatory._`, and its subsections share its status. A normative section may hold an explanatory subsection, marked the same way, but an explanatory section's subsections are all explanatory. So a forgotten marker makes a section stricter, never looser. The ballot types and the tie-break framework mark their sections the same way, and the spec-version template marks each of its sections.

- **Normative** sections never change. They hold everything a count depends on, and everything an engine fix is checked against: ballot validity, counting rules, tie-break points, parameters, the edition of the official rules it follows, worked examples and the golden datasets it names, with all of `<n>.json`. A normative section cites no footnote, since a footnote's text sits wherever the page defines it, outside the section. Any change to one is a new spec version, whether it's a fix, a clarification, an addition, a change to the official rules, or a newer version of the ballot types or the tie-break framework. A worked example that disagrees with the counting rules is an error in the spec version, fixed by a new one.
- **Explanatory** sections are corrected in place. They hold the explanations.

These are corrected in place too:

- family pages and `criteria.md`;
- `datasets.md`, apart from each golden dataset's files, conversion and expected result, which a spec version's Golden datasets section relies on, so a change to any of them is a new golden dataset;
- catalogue entries, apart from their ballot type and whether they elect one winner or several;
- a scenario, apart from its ballot sets' options, lot orders and ballots;
- a spec version's heading, when its voting method's name is corrected;
- a link whose target has moved, in any section, since the check that normative sections never change compares their text, not their links' targets, though a normative section's link to a golden dataset or a reference always leads to the same one;
- a note that a newer spec version supersedes this one, in its first section, which is explanatory.

### The ballot types and the tie-break framework

These are versioned as spec versions are: their normative sections, and their `<n>.json`, never change, and a change to one is a new version. A new version arrives in the same change as a new spec version of each voting method whose counting it changes, naming the new version. A voting method it doesn't affect keeps naming the version it has.

### A new spec version, or a new voting method

A change to how a voting method counts is a new spec version when it corrects or completes the same procedure, or follows a change that replaces the official rules it's based on. It's a separate voting method when it stands beside the old one, such as another jurisdiction's rules, or when it changes the ballot type, or whether the voting method elects one winner or several. Anything that only sizes the poll, such as the number of seats, is a parameter.

### Making a spec version

A voting method's first spec version is copied from [the spec-version template](templates/spec-version.md), and the change that adds it moves the catalogue entry's expected parameters into `1.json`. Each later one is made in two commits:

1. One commit copies `<n>.md` and `<n>.json` to `<n+1>.md` and `<n+1>.json`, unchanged.
2. The next commit makes the changes, replaces the copied "Changes from version n−1" section, if there is one, with a "Changes from version n" section, and adds a note to `<n>.md` that version `n+1` supersedes it. If the changes alter which voting criteria the voting method passes, that section says so, and the catalogue entry follows.

Review then sees the changes as an ordinary diff.
