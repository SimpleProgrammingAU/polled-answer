# ErrorSummary

Everything that has to be fixed before going on, at the top of the form.

- It appears when the button is pressed, and takes the keyboard's focus, so it has `tabindex="-1"`.
- Each line is a link that moves the focus to the field it's about, in the page's order, with the same words as that field's own error.
- Its heading says how many things there are. When there's only one, the heading can say what it is, as RankedBallot's does.
