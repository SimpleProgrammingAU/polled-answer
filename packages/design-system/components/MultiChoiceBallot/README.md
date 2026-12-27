# MultiChoiceBallot

A ballot that marks several options, in no order.

Each row is a checkbox and its option's name, and all of the row can be pressed. The question says how many the voter may choose. The line under the ballot counts them, in a `role="status"` element.

When the voter goes over the limit, keep every mark, and say how many to take off. Never take one off for them.

## On every ballot

- Options are in the order the poll gives, in one column, all the same size, weight and space apart. A name wraps, and is never cut short.
- Nothing is marked to begin with.
- Whatever the voter marks gets the highlighter. Nothing else on the ballot does.
