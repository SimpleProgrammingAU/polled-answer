# DataTable

Numbers that a visitor will compare, such as each option's total.

- Give it a `caption`, which says what the numbers are in a few words. On a phone it scrolls with the table, so a long one is cut off at first. When a heading just above the table already says it, add `pa-hidden` to the caption, so that only a screen reader reads it.
- **A header row** names the columns: `th` cells with `scope="col"` in a `thead`. It's bold, with a line under it.
- **A header column** names the rows: a `th` with `scope="row"` at the start of each. It's bold, with a line beside it. Leave it out only when no cell names its row.
- A table can have either, or both. There's no class for them: they look like headers because they are, so a screen reader is told the same.
- **Banding** shades every second row (`pa-table-banded-rows`) or column (`pa-table-banded-columns`), to lead the eye across a wide table or down a long one. Use one or neither, never both, and leave it out below five columns or eight rows. When each row is an option, band the columns, so that no option is shaded and another isn't. When each column is one, band the rows.
- Don't band a table that shades a cell for a reason, as CountRounds does.
- Numbers line up on the right (`pa-number`), under a heading that does too. Give every number in a column the same number of decimal places, and write a negative one with a minus sign (−), not a hyphen.
- Options are in the poll's order. If the table is in another order, such as by total, say so in the caption.
- Put it in a `pa-scroll` box, with a name and `tabindex="0"`, so that a wide table scrolls in its box and the page doesn't.

For fewer than four numbers, write a sentence.
