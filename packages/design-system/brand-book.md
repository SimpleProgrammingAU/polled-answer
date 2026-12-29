# Polled Answer's brand book

Polled Answer shows how voting methods count ballots, and runs polls whose results anyone in their audience can check. Its pages have two jobs: to be understood by someone who has never thought about voting methods, and to give nobody a reason to think that they favour an option.

Every word in the components' examples is a sample. The numbers are real: they're from the scenario "Same ballots, different winners", and from the engine's own counts of it.

## Neutrality

A page that seems to prefer an option, or a voting method, has failed, however good it looks.

- **Options are told apart by name alone.** They have no colour, letter, icon or picture. Every option has the same size, weight and space, and its name wraps rather than being cut short. There are two exceptions: a result shows the elected ones larger, though no bolder, and a closed drop-down can't wrap (see Option).
- **`brand` and `mark` belong to the visitor.** On an option, they only ever show what the visitor marked, picked or chose to follow, and the control they used is always on the same page. What the count did is in `ink`.
- **`error` and `warning` are about the page,** such as a field to fix. They're never on an option or a result.
- **Order never depends on how an option did,** except that a result puts the elected ones first, in the order it elects them. Options are otherwise in the poll's order. A page of results says so once, above them, and not in each box. Voting methods are in the order the visitor picked them, or A to Z.
- **Nothing celebrates.** There are no ticks, crosses, medals or confetti on a result, and nothing moves when it appears.
- **No voting method is the right one.** Say what each asks of the ballots. Words such as "fair", "best", "wrong" and "wasted" take a side.
- **Samples are never political.** Use animals, food or colours, never a party, a politician or an issue. A real election with its sources beside it, such as a scenario's, isn't a sample.

## Voice

Plain, exact and even-handed.

- **Write for someone new to it.** Use short sentences and everyday words. Explain a voting term the first time it's used on a page.
- **Use the glossary's words,** and the same one each time: a poll, an option, a ballot, a voting method, a count, a result.
- **Say what happens.** "Each round eliminates the option with the fewest ballots", not "The weakest options are knocked out".
- **Speak to the visitor as "you",** and use "we" only for the people who run the site. The page about AI says "I" instead, since the person who runs the site gives their own view there. Two things speak as the visitor instead: a button on a ballot, since it says what its voter would ("Clear my ballot"), and the headings, links and buttons for the visitor's own ballots ("My ballots", "Count my ballots"). A message about those ballots still says "you".
- **Give numbers as they are:** "18 of 55 ballots", not "a third" or "only 18".
- **Write headings as sentences,** with a capital for the first word and for names. Voting methods keep the capitals that their own pages give them, so it's "Borda count" and "Ranked Pairs", but "instant-runoff" inside a sentence.
- **Use Australian English.** Leave out exclamation marks, emoji and jokes.

## Colour

One pink, on white or on soft charcoal, with everything else in ink. The light theme comes first, since most visitors are here to read.

- Page: `ground`, with `ink` text and `ink-soft` for what supports it.
- Lines: `rule` for anything that holds the page together, `hairline` between rows in a box, and `outline` around something that can be filled in or picked.
- Pink: `brand` for links, main buttons, the border of what's picked and the logo's ribbon. `mark` is the highlighter behind it, and text on it is always `ink`.
- Tables: `quiet` behind every second row or column, or behind the cell of the round that puts an option out of the count, beside the word that says so. Never both in one table.
- Messages: `quiet` behind information, `warning` on `warning-ground`, `error` on `error-ground`. Each has an icon and words as well.

Colour never carries a meaning alone. In greyscale, every state still has to be clear.

Text has a contrast of at least 4.5 to 1 with what's behind it, and a border or an icon at least 3 to 1, in both themes. A check holds every pair that the components use to that. A new pair goes in the check before it goes on a page.

The colours follow the visitor's device, until they choose Light or Dark in the footer.

## Type

One family, Atkinson Hyperlegible Next, which the Braille Institute of America made for readers with low vision. It keeps apart the letters and numbers that are easily confused, such as I, l and 1, and 0 and O.

- `title` once on a page, then `heading`, `subheading` and `list-heading`. Each level has a line of its own as well as a size, so that a heading is never just bolder text. See the Heading component.
- `body` is 18px. Nothing is smaller than `small`, 16px, and nothing that matters is in it alone. Only the "AI" on the logo's tag is smaller: it's part of a picture, and a screen reader is given it in words.
- `option` for a name on a ballot, `elected` for one in a result.
- Figures are all the same width, so numbers line up.
- Sizes are in rem, so they follow the size that a visitor's browser is set to.
- Lines are at most 62 characters long, and start at the left.
- For emphasis, use bold. There's no italic, and never capitals for a whole word.

The font has the letters of most European languages. A name in any other script is shown in the device's own font.

## Shape and layout

Drawn like a ballot paper: ruled lines, square boxes and plenty of white.

- Lines and borders are 2px, and corners are 4px. There are no shadows, gradients or pictures behind text.
- A line crosses the page's content between one section and the next. Only the header's and the footer's cross the whole page.
- Spacing comes from the scale: `space-6` inside a box, `space-9` or `space-13` around a section.
- Everything is one column on a narrow screen, down to 320px. From 800px wide, a narrow part can sit beside a wide one.
- Every page works with text at twice its size, without scrolling sideways. Only a wide table scrolls, in a box of its own.

## Icons

A few from Lucide, always beside words. An icon never stands for an option, a voting method or a result. See the Icon component.

## Logo

The logo is a P with a ribbon that turns round its stem, and "AI" on a tag. It's temporary. It was made with AI, which is what the tag says, and a person will design the one that replaces it. See the Logo component.

- **The logo is the picture alone.** The word mark is the name beside it, "Polled Answer", which is always text in the page's own font. The header of every page has both, in one link to the home page.
- **Leave it as it's drawn:** its colours, its shape and its tag. It has no shadow, no box and no movement.
- **It's never on an option, a voting method or a result,** and never stands for one.
- **A browser's tab shows a simpler icon:** the ribbon's top turn, in white on a `brand` square. The whole logo can't be read at 16 pixels.

## Movement

Almost none. Only the bar that shows a count is still going moves, and it's still for someone who asks for less motion. Nothing slides, fades or bounces, and nothing moves by itself for longer than it takes to count.

## Accessibility

Every page meets WCAG 2.2 AA. A ballot that someone can't cast by themselves isn't a secret one.

- **Everything works with a keyboard,** in the order it's read. The focus ring is `focus`, 3px thick with a gap, and is never removed.
- **Everything that can be pressed** is at least 44px each way.
- **Nothing needs dragging,** a mouse held over it, or a steady hand.
- **Use the browser's own controls,** such as a radio button or a list, and change how they look rather than what they are.
- **Everything has a name** that makes sense alone, such as "Move Wombat up".
- **What changes is read out:** a count that starts or finishes, an error, a list's new order.
- **A device's own high-contrast colours** replace these, so what's picked has an outline or the device's own highlight, and a followed option's name has an underline.
- **There's no time limit** on filling in a ballot, other than the poll's own closing time.
