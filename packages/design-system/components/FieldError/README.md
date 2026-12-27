# FieldError

What's wrong with one field, beside it.

- Say what to do, or which rule is broken, in a few words: "Enter a whole number of ballots, such as 12", "2 is used twice".
- Never blame the visitor, and leave out "invalid", "oops" and "please".
- Give it an `id`, and name it in the field's `aria-describedby`, with `aria-invalid="true"`.
- An error shows in four ways, so none of them has to be seen: an icon, words, a thicker border and a colour.

Check a field when the visitor leaves it or presses the button, not while they're typing. Take the error away as soon as it's fixed.
