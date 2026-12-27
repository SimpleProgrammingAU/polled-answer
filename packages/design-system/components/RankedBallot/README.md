# RankedBallot

A ballot that puts options in order, shown in whichever of three ways suits the voter.

## The ballot views

- **Number boxes**, the first view. The voter writes 1 beside their first choice, 2 beside their second, and so on, as on an Australian ballot paper.
- **A list** that starts empty. The voter adds one option at a time, then can move or remove it. If it started full, the poll's own order would be a ready-made ballot.
- **A grid,** when there are 10 options or fewer. Each option has a row of numbers to pick from, which goes under its name when there are more than six.

Changing the view keeps every mark. The choice is kept only in the voter's browser, and is never sent to the server or stored with the ballot, because it could show that a voter has a disability.

## Numbers that break a rule

Mark each box that breaks a rule, and say which rule: "2 is used twice", "There's no 3". Put the same thing in an error summary. Never change a number, or offer to: only the voter knows which one they meant.

Whether options may share a number, and how many have to be ranked, are the poll's rules. Say them above the ballot.

## Checking the ballot

Before a ballot is cast, show it in the voter's order, however it was filled in, then name the options left unranked, and how many.

## Keyboard and screen readers

- Every box, number and button has its option's name: "Move Wombat up", "Rank next: Platypus". The words that show come first and together, so that someone who speaks their commands can say them.
- Nothing needs dragging. A page may add dragging to the list, but never in place of its buttons.
- When the list changes, say where the option went in a `role="status"` element, such as "Wombat is now 1 of 3", and keep the focus on the button that was pressed. When that button goes, move the focus to the option's next one.
- In the grid, each option is a `radiogroup`, so the arrow keys move along its numbers. Once an option has a number, a "Clear" button goes beside its name.

## On every ballot

- Options are in the order the poll gives, in one column, all the same size, weight and space apart. A name wraps, and is never cut short.
- Nothing is marked to begin with.
- Whatever the voter marks gets the highlighter. Nothing else on the ballot does.
