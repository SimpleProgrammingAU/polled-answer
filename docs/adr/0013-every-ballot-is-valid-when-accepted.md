---
status: accepted
---

# Every ballot is valid when it's accepted, so a count never skips one

Polled Answer checks every ballot against its ballot type's validity rules and its voting method's before accepting it, and refuses one that breaks any of them. So a poll never holds an invalid ballot, and a count given one fails rather than skipping it. A voting page can stop a voter making the mistakes that make a paper ballot informal, so a refused ballot is a mistake the voter fixes before casting, not a choice they made. A voter who means to back none of the options doesn't do it with an invalid ballot: a poll that offers abstention makes it a valid choice that its rules define.

## Considered Options

- **Counting informal ballots, as paper elections do**: rejected. On paper, an informal ballot is cast and counts towards turnout but for no option, whether its voter meant it or made a mistake. Accepting invalid ballots would bring back that question of which it was, which a voting page otherwise removes, and the answer would depend on rules applied after the fact.
- **An engine that skips invalid ballots and reports how many it skipped**: rejected. A count that skips ballots can change a result without anyone seeing why, and anyone recomputing a poll's result from its export must count exactly the ballots its result counted. Nor would the number mean much: a voter who fixes a mistake, or a client that retries, adds to it.

## Consequences

- From phase 5, the API checks a ballot against its ballot type's rules and its voting method's before it accepts the ballot or issues a receipt.
- Phase 3's engine fails on an invalid ballot. Its `checkBallot`, which the API will call, and its `count` share one check, and nothing after it checks a ballot again, so a bug in that check could let an invalid ballot change a result rather than stop the count.
- A ballot accepted by mistake, such as through a bug in the API's checks, stops the count, because nothing in a poll's log is ever removed. The operator publishes an incident record, and the organisation decides what happens to the poll, as it does after any other incident, so the bug never decides which ballots count.
- Each golden dataset converts its source's ballots as the source's official rules treat them, such as Burlington's overvotes, and records the source's informal count beside it.
- An abstention, if a poll offers one, is a valid choice that its rules define, recorded and included in turnout, never an invalid ballot. Phase 5 decides whether polls offer one.
