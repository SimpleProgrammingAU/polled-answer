# Cross-checks

<!-- The implementations' names, functions and files, and pref_voting's author. -->
<!-- cspell:ignore numba numpy Holliday -->

A [cross-check](../../GLOSSARY.md) counts the same polls with the engine and with an independent implementation of their voting method, and compares what the two give. Each spec version the engine counts is cross-checked against one, as this page lists. Where their rules differ, the comparison allows for the difference, and this page says how. Every other difference is a mistake, in the engine or in the implementation, and is fixed or written down here. [CONTRIBUTING](../../CONTRIBUTING.md#cross-checks) says how to run them.

A cross-check counts each golden dataset that a spec version names, with the worked examples' lot order, and polls that the engine's property tests generate, with their own lot orders. It compares every number that both give, such as each option's total or head-to-head counts, and the result. How fully it compares each poll's result is one of three checks:

- **Full:** the implementation gives the result the engine does: the options it elects or ties for first, or its order of election.
- **Weaker:** a tie breaks under rules that the two don't share, so the result is compared only as far as their rules agree, as each spec version's section says.
- **None:** the result isn't compared, and only some of the numbers are: the implementation declined to count the poll, or counts it under rules that part from the spec version's in a way the comparison can't allow for.

Each run prints how many polls got each check under each spec version. The numbers aren't a pass or a fail, but a weaker check or none on most of a spec version's polls would leave its result barely checked.

## The independent implementations

### pref_voting

[pref_voting](https://github.com/voting-tools/pref_voting), by Eric Pacuit and Wes Holliday, is a Python library of voting methods, under the MIT licence, which lets anyone use it. The cross-checks use version 1.18.2, from PyPI, in Python 3.13, since its numba needs Python 3.10 to 3.13. Every package it needs is pinned to the version a `pip freeze` gave once it was installed, in [`requirements.txt`](../../packages/engine/cross-checks/images/pref-voting/requirements.txt).

It has no command line, so a short driver, [`count.py`](../../packages/engine/cross-checks/images/pref-voting/count.py), reads the polls as JSON and writes each one's result, by calling the functions each spec version's section names. It decides only what this page says: which of pref_voting's functions each spec version is counted with, and with what settings, such as Schulze's strength of a defeat. [`pref-voting.ts`](../../packages/engine/cross-checks/lib/pref-voting.ts) writes each ballot as pref_voting reads it, and [`comparisons.ts`](../../packages/engine/cross-checks/lib/comparisons.ts) compares what the driver gives with the engine's count.

- A ranked ballot is a `ProfileWithTies` ranking, each group of options it ranks equally sharing a place. Every spec version that counts ranked ballots, but instant-runoff, ranks an option a ballot ranks above each it leaves unranked. So their profiles call `use_extended_strict_preference()`, which makes pref_voting count them that way.
- A single-choice ballot is a ranking of its one option.
- A multi-choice or scored ballot is a `GradeProfile` grade for each option.

### ConcreteSTV

[ConcreteSTV](https://github.com/AndrewConway/ConcreteSTV), by Andrew Conway, counts STV under the rules of Australian elections. Its rules for the Senate include those that reproduce the AEC's counts from 2013 to 2022, mistakes and all, and `FederalPost2021`, its author's reading of the Commonwealth Electoral Act for a count by computer since the Act's amendment in 2021. It's under the GNU Affero General Public License, version 3 or later, which its README gives and its `agpl-3.0.txt` holds. The cross-checks run it unmodified, as a separate program, in a container that's built on the machine that runs them and isn't published. None of its code is linked into or distributed with Polled Answer: the image's [`Containerfile`](../../packages/engine/cross-checks/images/concrete-stv/Containerfile) fetches its source when it builds. So the licence asks nothing of Polled Answer.

It has no releases, so the cross-checks build its commit `98aa16d`, of 17 October 2026, with Rust 1.100. It commits no `Cargo.lock`, so the image's [`Cargo.lock`](../../packages/engine/cross-checks/images/concrete-stv/Cargo.lock), made once by `cargo generate-lockfile` at that commit, pins every crate it builds with. The lockfile lists those crates' versions and hashes, and holds none of ConcreteSTV's code. The Debian packages its build and its program need come from [snapshot.debian.org](https://snapshot.debian.org/) as Debian's archive was at a fixed time, so every build installs the same versions.

[`count.sh`](../../packages/engine/cross-checks/images/concrete-stv/count.sh) counts each poll with its program `concrete_stv`, under its rules `FederalPost2021`, and writes each one's transcript. [`concrete-stv.ts`](../../packages/engine/cross-checks/lib/concrete-stv.ts) writes each poll as a `.stv` file, with every ballot marked below the line, and reads each transcript.

## Spec versions

### Plurality, spec version 1

pref_voting's `plurality` counts each ballot as a ranking of its one option. The cross-check compares each option's total with `plurality_scores()`, and the options tied for first with the options `plurality` elects, since pref_voting gives every option tied for first. Their rules don't differ.

### Approval, spec version 1

pref_voting's `approval` counts a `GradeProfile` in which each ballot grades each option it selects 1 and each other option 0. The cross-check compares each option's total with its sum of grades, and the options tied for first with the options `approval` elects. Their rules don't differ.

### Score, spec version 1

pref_voting's `score_voting` counts a `GradeProfile` of the ballots' scores, adding up each option's. The cross-check compares each option's total with that sum, and the options tied for first with the options `score_voting` elects.

- **An unscored option.** The spec version counts an option a ballot leaves unscored as the scale's `min`, while `score_voting` adds nothing for it, which is the same only when `min` is 0. Its `ungraded_score` doesn't help: it scores only an option that no ballot grades. So each ballot is written with a score for every option, the scale's `min` for each it leaves unscored.
- **Large totals.** pref_voting adds up the grades with numpy, whose 64-bit integers hold every total a generated poll reaches: at most 40 ballots, each giving a score no larger than 2⁵³ − 1.

### Instant-runoff, spec version 1

pref_voting's `instant_runoff_tb` counts the ballots as a profile, eliminating one option a round, the one with the fewest first preferences. The cross-check compares the option elected with its winner. pref_voting gives no round's totals, so they aren't compared.

- **A tie for last.** The spec version first looks back to the earlier rounds, then to the lot order. `instant_runoff_tb` has no rule but its tie-breaker, a list of the options in which the first is eliminated first. So it's given the lot order reversed, which eliminates the option the lot order puts last, as the spec version's second rule does. When an earlier round breaks a tie for last, the check is weaker: the option elected must be one that pref_voting's `instant_runoff_put` gives, which elects each option that some order of eliminating the options tied for last would elect.
- **A majority.** The spec version elects an option with more than half the continuing ballots, while pref_voting goes on eliminating options until one is left. That elects the same option, as the spec version's [Where its rules come from](specs/instant-runoff/1.md#where-its-rules-come-from) explains.

### Borda count, spec version 1

pref_voting's `borda_for_profile_with_ties` counts the ballots with `symmetric_borda_scores`, which gives each option 1 point for each option a ballot ranks it above and takes 1 for each option the ballot ranks above it, as the spec version's points do. The cross-check compares each option's Borda score with `borda_scores()`, and the options tied for first with the options it elects. Their rules don't differ.

### Schulze, spec version 1

pref_voting's `beat_path` counts the ballots by Floyd and Warshall's method, which finds each option's strongest path to each other. The cross-check compares each option's head-to-head count over each other with pref_voting's `support`, and the potential winners with the options `beat_path` elects.

- **A defeat's strength.** The spec version compares two defeats by their winners' head-to-head counts, then by their losers', fewer being stronger. `support` alone compares only the first. So `beat_path` is given the strength _w_ × (_n_ + 1) + (_n_ − _l_) for a defeat _w_–_l_ in a poll of _n_ ballots, which orders defeats exactly as the spec version does.

### Ranked Pairs, spec version 1

pref_voting's `ranked_pairs_with_test` counts the ballots by margins, as the spec version does. The cross-check compares each option's head-to-head count over each other with `support`, and the options tied for first with the options it elects.

- **Equally strong defeats.** The spec version orders equally strong defeats by the lot order, as Zavist and Tideman do with their tie-breaking ranking. `ranked_pairs_with_test` instead gives every option that some order of them would elect, so when the engine breaks a tie among equally strong defeats, the check is weaker. Without one, the options it gives are those tied for first: it takes two options whose head-to-head counts are equal as two equally weak defeats, one each way, after every other, but in some order of them each option tied for first beats every other.
- **Too many orders.** `ranked_pairs_with_test` tries every order of each group of equally strong defeats, and declines to count a poll with more than 3,000 orders to try. Then the head-to-head counts are compared, and the result isn't. Small polls decline most, since their head-to-head counts are equal most often.
- **Too many orders to count.** Version 1.18.2 counts the orders to try by multiplying factorials with numpy's 64-bit integers, which overflow. A poll whose defeats fall into groups of 5 and 20 has 2.9 × 10²⁰ orders, but the product comes out below 0, so `ranked_pairs_with_test` sets out to try them all, which would never finish. So the driver counts the orders first, with Python's exact integers, and gives no result for a poll with more than 3,000, as `ranked_pairs_with_test` means to.

### Copeland, spec version 1

pref_voting's `copeland` gives each option 1 for each option it beats and takes 1 for each option that beats it, as the spec version's Copeland score does. The cross-check compares each option's head-to-head count over each other with `support`, each option's Copeland score with `copeland_scores()`, and the options tied for first with the options `copeland` elects. Their rules don't differ.

### Australian Senate STV, spec version 1

ConcreteSTV counts each poll under its rules `FederalPost2021`, from a `.stv` file in which every ballot is a paper marked below the line, as the engine reads it: the golden dataset's papers are read as its golden test reads them, so the AEC's files themselves aren't compared. The cross-check compares the quota, and then each round: each option's votes, the exhausted votes, the votes lost to rounding and the options elected, and from round 2 the option whose ballots are transferred, their transfer value, and the ballots each option and the exhausted ballots gain or lose. Then it compares the number of rounds, the options excluded, in their order, and the order of election.

- **A tie the lot order breaks.** ConcreteSTV breaks a tie its rules leave by favouring the candidate it lists later. So the `.stv` file lists the options in the lot order reversed, which favours the option the lot order puts first, as the spec version's lot order does.
- **An option with no ballots.** The spec version's exclusion of an option with no ballots takes no round, while ConcreteSTV gives it a count of its own, which changes no option's votes. So such a count is compared as part of the round before it.
- **Three or more tied in the order of election.** ConcreteSTV orders options elected in the same count with equal votes by the latest count at which all of them had different votes, where the spec version compares them two at a time, as its [Official rules](specs/au-stv-senate/1.md#official-rules) say. They give the same order for two tied options, but not always for three or more. So when three or more tie, and their votes weren't all equal in some earlier round, the check is weaker, even when that round only splits them into groups and the lot order settles every place. The rounds are compared up to the round of the tie, whose options elected are compared in any order, and the number of rounds, the options excluded and the order of election aren't compared.
- **Fewer options than seats.** The spec version elects every continuing option once they're no more than the unfilled seats. ConcreteSTV elects them only when they're exactly as many, as subsection 273(18) has it, and otherwise goes on electing those that reach the quota and excluding the rest, one a count. A poll with at least as many options as seats never has fewer continuing options than unfilled seats, since an exclusion leaves at least as many as there are seats to fill. But a poll can start with fewer, which no Senate election has, and then only the quota and round 1 are compared, and not the result.
