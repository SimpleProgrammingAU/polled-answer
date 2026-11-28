# Voting criteria

A voting criterion is a standard that a voting method meets, or fails, across every possible set of voters' preferences. Each catalogue entry lists the voting criteria that its voting method passes and fails, each by its identifier here, with the sources that say so ([README](README.md#a-catalogue-entry)).

A voting criterion is about what voters prefer, not what their ballots show. Each voter ranks the options in their own mind, and fills in the ballot that their poll's voting method asks for sincerely: a single-choice ballot marks their favourite, a multi-choice ballot never approves of an option without approving of every option they prefer to it, a ranked ballot ranks every option, in the order they prefer them, and a scored or graded ballot never puts an option above one they prefer to it. A voting method passes a criterion when every such set of sincere ballots meets it, and fails it when one set doesn't. Where a count ties, every result that breaking the tie could give has to meet it. A poll that limits how many options a ballot ranks doesn't let voters rank every option, so a verdict on a voting method that counts ranked ballots needn't hold for it.

A criterion that's only for voting methods that elect one, or only for those that elect several, says so in its first paragraph, and only their catalogue entries list it.

## Condorcet winner criterion

_For voting methods that elect one._

An option is the Condorcet winner when, for each other option, more voters prefer it to that option than prefer that option to it. A voting method passes the Condorcet winner criterion when it elects the Condorcet winner whenever there is one, and a voting method that passes it is called Condorcet-consistent ([Zwicker, 2016, p. 35](references.md#zwicker-2016)).

For example, take 12 voters: 3 prefer B to A to C, 4 prefer A to B to C, and 5 prefer C to B to A. B is the Condorcet winner, since 8 voters prefer B to A and 7 prefer B to C. Each sincere single-choice ballot marks only its voter's favourite, so Plurality counts 5 ballots for C, 4 for A and 3 for B, and elects C. Read from the ballots alone, the criterion would say that Plurality always passes, because a ballot that marks C shows no preference between A and B.

There isn't always a Condorcet winner, because voters' preferences can go round in a cycle: more voters can prefer A to B, B to C and C to A. A voting method that passes the criterion still has to say who wins then, and the Condorcet methods differ in how.

## Condorcet loser criterion

_For voting methods that elect one._

In a poll with two options or more, an option is the Condorcet loser when, for each other option, more voters prefer that option to it than prefer it to that option. A voting method passes the Condorcet loser criterion when it never elects the Condorcet loser ([Schulze, 2026, Section 4.8](references.md#schulze-2026)).

The 12 voters in the Condorcet winner criterion's example have a Condorcet loser too: C, since 7 of them prefer A to C, 7 prefer B to C, and 5 prefer C to each. Plurality elects C, so the one example shows Plurality failing both criteria. But a voting method can pass one of them and fail the other: Instant-runoff and the Borda count never elect the Condorcet loser, but they don't always elect the Condorcet winner.

## Mutual majority criterion

_For voting methods that elect one._

Take any set of a poll's options. When more than half the voters each prefer every option in the set to every option outside it, an option in the set must be elected ([Woodall, 1994, Section 4](references.md#woodall-1994); [Schulze, 2026, Section 4.8](references.md#schulze-2026)). Those voters don't have to agree on the order of the options in the set, and exactly half of them isn't enough: of 12 voters, it takes 7. A voting method passes the mutual majority criterion when it always elects such an option. Woodall calls it Majority, and Schulze the majority criterion for solid coalitions.

When the set has one option, the criterion asks that an option more than half the voters prefer to every other be elected, which is called the majority criterion ([Schulze, 2026, Section 4.8](references.md#schulze-2026)). That case isn't a criterion of its own here: a voting method that fails it fails the mutual majority criterion too, and one can pass it and still fail the mutual majority criterion, as Plurality does. And the mutual majority criterion asks what the [Droop proportionality criterion](#droop-proportionality-criterion) asks of a poll that fills one seat ([Woodall, 1994, Section 4](references.md#woodall-1994)).

The 12 voters in the Condorcet winner criterion's example show Plurality failing this criterion as well. The 3 who prefer B to A to C and the 4 who prefer A to B to C, 7 in all, each prefer A and B to C. But their ballots are divided between A and B, and Plurality elects C. Plurality does pass the majority criterion, though: an option that more than half the voters prefer to every other is the favourite each of them marks, so it's elected.

The criterion tells apart voting methods that the two Condorcet criteria don't. Instant-runoff passes it, though it fails the Condorcet winner criterion: on the same 12 voters, it eliminates B and elects A, which is in the set, though B is the Condorcet winner. The Borda count fails it, though it passes the Condorcet loser criterion: in [its first worked example](specs/borda/1.md#a-condorcet-winner-not-elected), 3 of the 5 voters prefer `alice` to every other option, and it elects `bob`.

## Droop proportionality criterion

_For voting methods that elect several._

It's about polls in which each option can win one seat at most, so it says nothing of a party-list method, under which one option can win several. Take any such poll that fills _k_ seats, any set of its options, and any whole number _j_. When more than _j_ ÷ (_k_ + 1) of the voters each prefer every option in the set to every option outside it, at least _j_ options in the set must be elected, or all of them when the set has fewer than _j_ ([Woodall, 1994, Section 4](references.md#woodall-1994)). Those voters don't have to agree on the order of the options in the set. A voting method passes the Droop proportionality criterion when it always elects that many. In a poll that fills one seat, it asks what the [mutual majority criterion](#mutual-majority-criterion) asks, which is the criterion a voting method that elects one is judged by.

With 3 seats, for example, a set of options that more than a quarter of the voters prefer to every other option must win at least one seat. One that more than half of them prefer must win at least two, and one that more than three quarters prefer must win all three, when it has that many options. Take a poll that fills 3 seats, with 10 voters and the options A to F: 6 voters prefer A, B and C to D, E and F, and 4 prefer D, E and F to A, B and C. Those 4 are more than a quarter of the voters, so at least one of D, E and F must be elected. Under Block voting, if each voter approves of their three favourites, A, B and C have 6 approvals each and D, E and F have 4 each, so A, B and C are elected, and none of D, E and F is.
