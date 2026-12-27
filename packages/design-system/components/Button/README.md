# Button

Something that happens on this page when it's pressed, such as counting the ballots.

- **`pa-button`** is for the one thing the visitor most likely came to do. Use one for each step.
- **`pa-button-quiet`** is for anything else, such as clearing a ballot.
- **`pa-button-small`**, with `pa-button-quiet`, is for a button that comes once in every row, such as beside an option. It holds one word, or an icon alone, which takes `pa-button-icon` as well. Either way, a screen reader hears what it acts on as well, from a `pa-hidden` element or an `aria-label`: "Move Wombat up".

Its words start with a verb, and say what will happen: "Count the ballots", not "Submit" or "OK".

There's no look for a disabled button. Leave the button working, and when it's pressed too soon, say what's missing in an error summary. While something is happening, show it with the Counting component.

To go to another page, use a link.
