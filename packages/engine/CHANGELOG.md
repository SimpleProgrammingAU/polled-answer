# Changelog

Changes to the tally engine, by its `version`. A result records the engine version that counted it, and what an engine version counts never changes ([versioning](../../docs/versioning.md#engine-versions)).

## Unreleased

- `count` takes less time under Instant-runoff, Schulze, Ranked Pairs and Copeland, and so does `chancesOf` under Instant-runoff. No result or trace changes.

## 0.3.0

- `chancesOf`, which works out each option's chance: the share of all possible lot orders under which a count of the same ballots elects it, exact wherever that takes few enough counts, and over a sample of lot orders otherwise.
- `count` checks each ballot once, before it groups those that mean the same, and no voting method's count checks them again. No result or trace changes.
- `count` takes less time under Ranked Pairs when equally strong defeats can't all be kept. No result or trace changes.
- `count` refuses ballots that aren't an array, such as a `Map` or a `Set`, which its types already rule out, with an `InvalidInputError` at `/ballots`.

## 0.2.0

- `countedSpecVersions`, which lists each spec version the engine counts, as `{ method, specVersion, ballotType }`, and `BallotTypeId`, the type of its `ballotType`.
- `InvalidInputError`, which `count` and `checkBallot` now throw for anything in their input they can't count, with a `path` to it, in place of a plain `RangeError`. `InvalidBallotError` extends it, at `/ballots/<index>`. Options are checked in order, so the first that's empty, isn't a string or repeats another is refused, at its index.

## 0.1.0

- `count`, the engine's entry point: it takes a poll's rules, options, ballots and lot order, and gives its result and its trace, in trace schema v1. It checks every ballot first, and throws an `InvalidBallotError` on the first that's invalid.
- `checkBallot`, which checks a ballot against a poll's rules under a spec version the engine counts, as ballot types version 1 defines the ballot type it counts, and gives every rule the ballot breaks. Single-choice, multi-choice, scored and ranked ballots are checked now, and graded ballots will be once a spec version that counts them is.
- Plurality, Approval and Score, each under its spec version 1.
- Instant-runoff, under its spec version 1, which counts in rounds.
- The Borda count, under its spec version 1.
- Schulze, under its spec version 1, from each option's head-to-head counts over the others.
- Ranked Pairs, under its spec version 1, from the same head-to-head counts.
- Copeland, under its spec version 1, from the same head-to-head counts.
- Australian Senate STV, under its spec version 1, which fills several seats in rounds, transferring surpluses and excluded options' parcels at exact transfer values.
- `senateBallotPaperReader`, which turns a Senate ballot paper's marks into a ranked ballot for Australian Senate STV, or finds the paper informal, as its spec version 1 says.
