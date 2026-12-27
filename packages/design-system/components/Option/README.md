# Option

An option's name, anywhere outside a ballot.

- An option is told apart by its name alone. It has no colour, letter, icon or picture.
- A name wraps, and is never cut short, whatever its length. The API takes up to 100 characters.
- **Following.** A visitor can pick one option to follow through every result, and `pa-option-followed` marks it there. None is followed until they pick one. It says nothing about how the option did.
- Add "(following)" in a `pa-hidden` element, since a screen reader doesn't read out the highlighter.
