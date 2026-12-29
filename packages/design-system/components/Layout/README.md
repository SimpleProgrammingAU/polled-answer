# Layout

The page's frame: its width, its sections with a line between them, its headings and its boxes.

- **Page.** `pa-page` goes on `body`, and every other class works only inside it. `pa-wrap` keeps content to the page's width.
- **Sections.** Each part of a page is a `pa-section` holding a `pa-wrap`. A line comes between one section and the next by itself, lined up with the text. Only the header's and the footer's lines cross the whole page.
- **Inside a section,** `pa-stack` puts parts one under another, `pa-parts` does the same with more room between them, for steps such as some ballots and then their results, `pa-columns` puts a narrow part beside a wide one from 800px, and `pa-divided` draws the line above a part, such as between a question and its ballot. One is enough. Next to a box's border, a line only adds clutter.
- **Boxes.** `pa-panel` holds what belongs together. Don't put a box in a box, except a notice about what's in it.
- **A list in text.** `pa-points` on a `ul` gives each point a bullet. Every other list has none, since what's in it, such as an option, has a look of its own.
- **Headings.** Each section and each box has one. See Heading.
- **The highlighter.** `pa-mark` goes on one phrase in a page's title at most, and nowhere else in text (see Heading). On an option's name, the highlighter only ever means that the visitor follows it, and has a class of its own: see Option.

Leave a `pa-hidden` element for words that only a screen reader needs, such as which option a button moves.
