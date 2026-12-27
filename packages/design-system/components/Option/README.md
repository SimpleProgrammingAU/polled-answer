# Option

An option's name, anywhere outside a ballot.

- An option is told apart by its name alone. It has no colour, letter, icon or picture.
- A name wraps, and is never cut short, whatever its length. The API takes up to 100 characters.
- **Following.** A visitor can pick one option to follow through every result, and `pa-option-followed` marks it there. None is followed until they pick one. It says nothing about how the option did.
- **The look.** The followed name is bold, elected or not, and no other name in a result's box is. In a table whose header column holds the options, every name is a little bold, and the followed one is bolder. The highlighter hangs a little below it, as it does under the header's current page, and starts level with the names around it. It has no border, which would push it out of line, and no underline, which would make it look like a link.
- **Never mark an option without the drop-down that marked it.** Wherever a page marks one, "Follow an option through every result" is on the same page, above it, with that option picked. Otherwise the mark looks like part of the result. It's a Select however few options there are, and its first choice is None. A closed Select can't wrap a long name, so it's the one place where a name can be cut off: the results show it in full.
- Add "(following)" in a `pa-hidden` element, since a screen reader doesn't read out the highlighter.
