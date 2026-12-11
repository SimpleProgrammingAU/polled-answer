# Changelog

Changes to the tally engine, by its `version`. A result records the engine version that counted it, and what an engine version counts never changes ([versioning](../../docs/versioning.md#engine-versions)).

## Unreleased

- `count`, the engine's entry point: it takes a poll's rules, options, ballots and lot order, and gives its result and its trace, in trace schema v1.
- Plurality, Approval and Score, each under its spec version 1.
