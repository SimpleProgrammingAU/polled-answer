# Layout

The page's frame: its width, its sections with a line between them, its headings and its boxes.

- **Page.** `pa-page` goes on `body`, and every other class works only inside it. `pa-wrap` keeps content to the page's width.
- **Sections.** Each part of a page is a `pa-section` holding a `pa-wrap`. A line comes between one section and the next by itself, lined up with the text. Only the header's and the footer's lines cross the whole page.
- **Inside a section,** `pa-stack` puts parts one under another, `pa-columns` puts a narrow part beside a wide one from 800px, and `pa-divided` draws the line above a part, such as between a question and its ballot. One is enough. Next to a box's border, a line only adds clutter.
- **Boxes.** `pa-panel` holds what belongs together. Don't put a box in a box, except a notice about what's in it.
- **Headings.** One `pa-title` on each page, then `pa-heading` for each section and `pa-subheading` for each box. Use the heading element that fits the page's outline, whatever it looks like.
- **The highlighter.** `pa-mark` goes on one phrase in a page's title, and nowhere else in text. It never goes on an option's name.

Leave a `pa-hidden` element for words that only a screen reader needs, such as which option a button moves.
