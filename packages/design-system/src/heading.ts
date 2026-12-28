// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

/** A heading's place in the page's outline: 2 for an `h2`. The page gives it to a component, which can't know what it's under. */
export type HeadingLevel = 2 | 3 | 4 | 5;

/**
Names the element of a heading.
@param level - Its place in the page's outline.
@returns The element's name.
@example
```ts
headingTag(2); // 'h2'
```
*/
export function headingTag(level: HeadingLevel): string {
	return `h${String(level)}`;
}

/**
Names the element of a heading that's inside a part with a heading of its own.
@param level - That part's place in the page's outline.
@returns The element's name, one level further in.
@example
```ts
headingTagWithin(2); // 'h3'
```
*/
export function headingTagWithin(level: HeadingLevel): string {
	return `h${String(level + 1)}`;
}
