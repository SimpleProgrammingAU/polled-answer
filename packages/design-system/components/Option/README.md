# Option

An option's name, anywhere outside a ballot.

- An option is told apart by its name alone. It has no colour, letter, icon or picture.
- A name wraps, and is never cut short, whatever its length. The API takes up to 100 characters.
- **Following.** A visitor can pick one option to follow through every result, and `pa-option-followed` marks it there. None is followed until they pick one. It says nothing about how the option did.
- **Never mark an option without the choices.** Wherever a page marks one, "Follow an option through every result" is on the same page, above it, with that option picked. Otherwise the mark looks like part of the result. Use Radio for up to seven options, and Select for more.
- Add "(following)" in a `pa-hidden` element, since a screen reader doesn't read out the highlighter.
