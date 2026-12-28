# BallotEditor

Options and ballots for a visitor to fill in, with ballots that are exactly alike filled in once.

It's for trying ballots out, not for casting one: whoever fills it in plays every voter. One voter's own ballot is a RankedBallot, a SingleChoiceBallot or one of the others.

- **Options** come first, each with a field for its name. Until one has a name, the ballots call it "Option 1", and so on. A name can have up to 100 characters, and the field takes no more.
- **A ballot group** looks like the ballot paper it becomes in BallotGroups. How many ballots there are goes where that one has its heading. Under it is a number box for each option, as on a RankedBallot, with the same rules and the same words for a number that breaks one.
- **The headings** are "Options", "Ballots", and one for each ballot group, a level further in. Give the first two the level that suits what they're under.
- **An empty box** leaves the option unranked. Say so above the editor.
- **Removing.** Each option has a "Remove" button until only two are left, and each ballot group until only one is. Removing an option takes its number off every ballot, and leaves the other numbers as they are, because only the visitor knows what they'd change them to.
- **The most there can be.** Once there are as many options or groups as the page allows, a line that says so takes the place of the button that adds one.

## Errors

The page decides what's wrong, and the editor puts each error beside its field. Check an option's name when the visitor leaves it, and a ballot group's numbers when they leave the whole group, since they depend on each other. Don't point out what isn't filled in yet until the visitor asks for the count. Then put everything in an ErrorSummary above the editor.

## Keyboard and screen readers

- Adding something moves the focus to its first field. Removing something moves it to the "Remove" button that takes its place, or to the button that adds one when there's no other.
- Each group's fields are in a `group` with its heading as its name, so a screen reader says which group a box is in.
