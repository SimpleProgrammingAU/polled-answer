# Comparison

Several voting methods' results for the same ballots, side by side.

- The methods are in the order the visitor picked them, or A to Z, and the page says which. No method comes first because of what it elected.
- Every box is the same size. None is called right, fair or best. Say what each method asks of the ballots instead.
- The heading says how many ballots there are, so it's clear that they're the same ones.
- When the page has more than one set of ballots, `ballotsId` is the `id` of the heading over them. Two sets can have as many ballots as each other, and a screen reader tells their results apart by it.
- When a count finishes, the page moves the focus to the heading, so it has `tabindex="-1"`.
- When the lot order broke a tie in any of the results, it goes above them all, once: "Lot order: Wombat, then Galah, then Echidna".
- The ballots are counted together, so when a count fails, there's a Notice in place of all of its results.
- Following an option marks it in every result at once. The drop-down starts on None.
- On a narrow screen, the results go one under another in the same order.
