# BallotGroups

Ballots that are exactly alike, shown once with how many there are, in whichever of four ways suits the visitor.

It's how a page shows what was counted, such as a scenario's ballots.

## The views

- **Ballot papers**, the first view. Each ballot group is a box headed by its count, with the ballot filled in below. The count is larger than the names, and not bold: its size is enough to set it apart. Its number boxes are in ink, because the highlighter is only for the visitor's own marks.
- **A list.** Each ballot group is a row, with its ranks one after another. It takes the least room.
- **A table.** Each ballot group is a row and each place is a column, so all the first choices can be read down one column. A wide one scrolls sideways in its box.
- **Bars.** Each ballot group has a bar for its share of the ballots, then its ballot as a sentence. The count is beside the bar in words, so the bar is hidden from screen readers.

"Show the ballots as" goes above them. It changes how the ballots look and nothing else, and applies wherever the site shows groups. The choice is kept only in the visitor's browser, and is never sent to the server, for the same reason as a ballot's view: see RankedBallot.

## A long list

More than 20 groups start as the 12 largest, with a button under them to show them all: "Show all 378 ballot groups". The same button then shows fewer. A bar's share is always of every ballot, shown or not.

## In every view

- The largest ballot group comes first, and ballot groups of the same size keep the order they were entered in.
- Every option's name has the same size and weight. A name wraps, and is never cut short.
- Options that share a rank share a number, or a cell in the table. In a sentence they're joined by "and": "Wombat and Galah, then Echidna".
- A ballot that leaves options unranked ends with its last ranked one. Say how many it left out only if the page is about that.
- One ballot is "1 ballot", not "1 ballots".
