# ScoredBallot

A ballot that gives each option a score.

- Each option has a row of scores to pick from, beside its name on a wide screen. More than six go under it on every screen, so that the name has room. For more than 11 scores, use a number field in each row.
- Say above the ballot which end is best, and what leaving an option blank means. A blank isn't a 0, and what it does to the count depends on the voting method.
- Two options can have the same score.
- Each option is a `radiogroup`, so the arrow keys move along its scores. Once it has one, a "Clear" button goes beside its name.

## On every ballot

- Options are in the order the poll gives, in one column, all the same size, weight and space apart. A name wraps, and is never cut short.
- Nothing is marked to begin with.
- Whatever the voter marks gets the highlighter. Nothing else on the ballot does.
