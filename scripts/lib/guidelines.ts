// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// It uses nothing of Node.js's, because Storybook reads the guidelines in a browser too (packages/design-system/.storybook/guidelines.ts).

/** What a component's README.md says, in the parts that its page in Storybook shows apart. */
export interface Guidelines {
	/** The first paragraph, which says what the component is. */
	readonly description: string;
	/** What follows that paragraph. */
	readonly rest: string;
}

/**
Reads a component's guidelines, whichever line endings their file was saved with.
@param text - What's in its README.md: a title, a paragraph that says what the component is, then the rest.
@returns The two parts after the title, each empty when it isn't there.
@example
```ts
readGuidelines('# Link\n\nSomewhere else to go.\n\n- Say where.\n'); // { description: 'Somewhere else to go.', rest: '- Say where.\n' }
```
*/
export function readGuidelines(text: string): Guidelines {
	const [, description = '', ...rest] = text.replaceAll('\r\n', '\n').split('\n\n');
	return { description, rest: rest.join('\n\n') };
}
