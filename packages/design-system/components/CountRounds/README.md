# CountRounds

How a count that goes in rounds reached its result, one round to a column.

- Options are in the poll's order in every table, so that each one's row can be followed across.
- The cell of the round that puts an option out of the count is shaded (`pa-out`), with "Eliminated" in an outline under its number (`pa-state-out`). "Elected" has the same solid label as in a result. Both are in ink, since they're what the count did. Use the voting method's own word: "Eliminated" under instant-runoff, "Excluded" under Australian Senate STV.
- The "Follow an option" drop-down goes above the table, unless it's already above it on the page. See Option.
- After an option is out of the count, its cells hold a dash, with "Out of the count" for a screen reader.
- Above the table, say what each round does in a sentence or two.

On a narrow screen the table scrolls sideways in its box. The box can take the keyboard's focus, so that the arrow keys scroll it, and it has a name of its own.
