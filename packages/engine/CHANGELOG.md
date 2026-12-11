# Changelog

Changes to the tally engine, by its `version`. A result records the engine version that counted it, and what an engine version counts never changes ([versioning](../../docs/versioning.md#engine-versions)).

## Unreleased

- `count`, the engine's entry point: it takes a poll's rules, options, ballots and lot order, and gives its result and its trace, in trace schema v1. It checks every ballot first, and throws an `InvalidBallotError` on the first that's invalid.
- `checkBallot`, which checks a ballot against a poll's rules, as ballot types version 1 defines single-choice, multi-choice, ranked, scored and graded ballots, and gives every rule it breaks.
- Plurality, Approval and Score, each under its spec version 1.
