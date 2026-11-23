# {Name}, spec version {n}

## About this spec version

_This section is explanatory._

_Copy this template to `specs/{method}/{n}.md`, with `{n}.json` beside it, and replace each part in braces and each paragraph in italics, keeping the sections in this order. The title is the catalogue entry's `name`, exactly, then the version's number, and it's followed directly by this section. Each section is normative unless it starts with the paragraph above, which an explanatory section keeps (`docs/methods/README.md`, "What never changes"). Once merged, a spec version's normative sections and its `{n}.json` never change, so a correction is a new spec version._

_Replace this with what {Name} does, in a sentence or two, for someone meeting it for the first time, and link its family page, `../../families/{family}.md`. Say which versions of the ballot types and the tie-break framework it counts under, as `{n}.json` names them. When a newer spec version supersedes this one, a note here says so and links it._

## Official rules

_The edition of the official rules this spec version follows, cited from the reference list as `../../references.md#{id}`, and where it departs from them and why, such as breaking a tie by the lot order where the rules have an officer draw lots. A voting method whose identifier starts with no jurisdiction's code follows no official rules: say so in a sentence._

## Ballots

_The ballot type it counts, which its catalogue entry names, from the version of the ballot types that `{n}.json` names, with a link to its section there. Which of the ballot type's parameters it fixes, in `{n}.json`'s `fixedParameters`, or narrows, and which each poll sets, and what each parameter in `{n}.json` means: `{n}.json` holds the values, which this section explains and never repeats. Then each validity rule it adds to its ballot type's, in full, or a sentence saying it adds none._

## Counting

_The counting rules, in numbered steps, from a poll's valid ballots to its result, with nothing left to judgement: how each ballot counts towards each option, what's compared, how any arithmetic stays exact (ADR 0003), and what the result is, with no ballots too. Where options can tie, name the tie-break point that breaks the tie, and link its heading below._

## Tie-break points

_A `###` section for each tie-break point that `{n}.json` declares, whose heading's id is the tie-break point's identifier, so `### Tie for first` is `tie-for-first`. Each says which options can tie there and what the count is choosing among them, then the rules that break the tie, in the order they apply, each in full, and last that the lot order breaks whatever they leave (`docs/methods/tie-breaks/1.md`, "Tie-break points", in the version `{n}.json` names). When the count can never tie, say so, and declare no tie-break points._

### {Tie-break point}

_Which options can tie, what the count is choosing, the rules in order, then the lot order._

## Worked examples

_At least one that shows the count's steps and, when the count can tie, one with a tie that the lot order breaks. Each gives the poll's options, its parameters and its ballots, every step of the count with its numbers, and the result. A tie gives the seed, the lot order drawn from it, and what the trace's `TieBroken` event records. The ballot types' example poll, with the options `alice`, `bob`, `carol` and `dave`, suits most. The engine's tests check against these examples._

## Golden datasets

_The golden datasets in `../../datasets.md` that the engine's count is checked against, each linked as `../../datasets.md#{dataset}` with what it checks and the expected result it's checked against, or a sentence saying this spec version names none._

## Voting criteria

_This section is explanatory._

_For each voting criterion its catalogue entry lists, link it as `../../criteria.md#{criterion}`, say whether {Name} passes or fails it and why, with an example where it fails, and cite the catalogue entry's sources from `../../references.md`. The catalogue entry holds each verdict, and this section explains it. `pnpm check:methods` requires the newest spec version to link each one._

## Changes from version {n−1}

_This section is explanatory._

_From version 2 on: what changed from the version before, and why. Version 1 leaves this section out._
