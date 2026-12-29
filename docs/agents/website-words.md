# The website's words

This repo's profile for a KAN task that puts words on a page. The maintainer writes every sentence on the website, and an AI writes none of them. A page is built before its sentences are written, so that the writing never holds up a pull request.

Every word of the website's own is in [`packages/website/src/words.ts`](../../packages/website/src/words.ts). The scenarios' words are in [`docs/methods/scenarios/`](../methods/scenarios), and the voting methods' names in the catalogue.

## Short labels

A heading, a button or a field's label is part of the design. List every one with the design, in a table, and the maintainer approves or edits it at the design hold. Then it goes in `labels`, or in the design system's component when the component always says it.

## Sentences

Anything longer is the maintainer's to write: a title, a paragraph, an error, a message.

1. **While building,** fill each place with what goes there until then: dot points on what a section will cover, or for a message, plain working text that says what happened. Mark each with `placeholder()`.
2. **Make a ticket for the writing,** with a Subtask for each Markdown file to fill in. Each file lists the places in the order they come on the page. For each, it gives the name in `words.ts`, where it shows, what the sentence has to say, what's there now, and room to write. Link the Subtasks as Aligned, so that they can share a pull request.
3. **Attach each file** to its Subtask once the design is approved, since the design settles the sections.

## The page about AI

The page at `/ai` says what AI does in Polled Answer. A task that changes that, such as by giving AI a new kind of work, also asks the maintainer for new words there.

## When a file comes back

The maintainer attaches the filled-in file to its Subtask, and commences that ticket.

- Copy the words in exactly, and take `placeholder()` off them. Don't correct or improve them.
- Check each fact against the counts, such as who wins under a voting method, and report any that doesn't match. The maintainer rewrites it.
- Give a scenario its `scene` in the same commit as the rest of its words: its `shows`, its `explanation`, its ballot sets' descriptions, and its dataset's `changes` when it has one. `pnpm check:words` can only tell that a `scene` is missing, so that stands for them all.
- Show the maintainer the page before the pull request goes ready.

The browser checks read their text from `words.ts`, so new words don't break them.

## Before the website is deployed

`pnpm check:words` lists what's still to be written: each `placeholder()`, and each scenario without a `scene`. It fails when there's any, and the website isn't deployed until there's none. It isn't part of `pnpm check`.
