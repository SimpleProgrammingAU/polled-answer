// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Finds the website's words that are still to be written (docs/agents/website-words.md).

import type { StoredScenario } from '../../packages/api/src/scenario.ts';
import { scenariosDirectory } from './methods.ts';

/** The website's own words, from the root. */
export const wordsFile = 'packages/website/src/words.ts';

// A call of the function that marks them, with the name that Prettier keeps on the same line, but not the function itself.
const placeholder = /^(?!\s*\/\/).*?(?:\b(?<name>\w+): )?(?<!function )\bplaceholder\(/v;

/**
Lists the words that aren't written yet: each placeholder in {@link wordsFile}, and each scenario without a `scene`.
@param words - What {@link wordsFile} holds.
@param scenarios - Every scenario.
@returns A message for each, or none.
@example
```ts
const words = "export const labels = { count: 'Count' };\nexport const page = {\n\ttitle: placeholder('What it does'),\n};";
unwrittenWords(words, [{ id: 'spoiler-effect' }]); // ["packages/website/src/words.ts:3: title isn't written yet.", "docs/methods/scenarios/spoiler-effect.json has no scene."]
```
*/
export function unwrittenWords(
	words: string,
	scenarios: readonly Pick<StoredScenario, 'id' | 'scene'>[],
): string[] {
	const places = words.split(/\r?\n/v).flatMap((line, index) => {
		const match = placeholder.exec(line);
		return match === null
			? []
			: [
					`${wordsFile}:${String(index + 1)}: ${match.groups?.name ?? 'something'} isn't written yet.`,
				];
	});
	const scenes = scenarios
		.filter(({ scene }) => scene === undefined)
		.map(({ id }) => `${scenariosDirectory}/${id}.json has no scene.`);
	return [...places, ...scenes];
}
