# Heading

The words over a part of a page that say what's in it, in four levels.

- **Title** (`pa-title`): the page's own, once on each page. The highlighter goes on one phrase of it, unless the title only names the page, as "Page not found" does.
- **Heading** (`pa-heading`): over a section. The section's line is above it.
- **Subheading** (`pa-subheading`): over a box. As the first thing in a `pa-panel` with `pa-stack`, it gets a line under it from edge to edge. In a notice, the icon goes beside it instead.
- **List heading** (`pa-list-heading`): over a list in a box, such as "Elected". It's small, with a line running from it to the edge.

Bold alone doesn't make a heading, since options' names and labels are bold too. So:

- A heading always has its line, its icon or its size to tell it from what's under it.
- Nothing in a box is larger than the box's heading, not even the name of an elected option.
- A heading never has a fill or a border all the way around it, which would make it look like a button.

Use `h1` to `h5` in the order of the page's outline, and don't skip a level. A screen reader's user moves through the page by them. A field's name is a `pa-label`, not a heading.
