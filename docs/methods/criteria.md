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
