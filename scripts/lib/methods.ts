// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Heading } from 'mdast';

import {
	ballotTypesFileErrors,
	type BallotTypesFile,
} from '../../packages/api/src/method-files.ts';
import { parseMarkdown, writtenText } from './markdown.ts';

/**
Checks a version of the ballot types (docs/methods/README.md, "What each file holds"). It has both its files: `<n>.json`, which is JSON that {@link ballotTypesFileErrors} accepts, and its page, `<n>.md`, which has a `##` heading for each ballot type, whose text is exactly the ballot type's name.
@param directory - The ballot types' directory, from the repository's root: `docs/methods/ballot-types`.
@param version - The version, as its files are named, such as `1`.
@param json - The text of `<n>.json`, or nothing when there's no such file.
@param page - The text of `<n>.md`, or nothing when there's no such file.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
ballotTypesViolations('docs/methods/ballot-types', '1', '{ "ballotTypes": [{ "id": "ranked", "name": "Ranked", "parameters": [] }] }', '# Ballot types, version 1\n\n## Ranking'); // ['docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.']
```
*/
export function ballotTypesViolations(
	directory: string,
	version: string,
	json: string | undefined,
	page: string | undefined,
): string[] {
	const file = `${directory}/${version}.json`;
	if (json === undefined) {
		return [
			`${file} is missing. Each version of the ballot types lists its ballot types there, beside its page.`,
		];
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch (error) {
		return [`${file} isn't valid JSON: ${String(error)}`];
	}
	const errors = ballotTypesFileErrors(parsed);
	if (errors.length > 0) {
		return errors.map((error) => `${file}: ${error}`);
	}
	const pageFile = `${directory}/${version}.md`;
	if (page === undefined) {
		return [
			`${pageFile} is missing. Each version of the ballot types has a page beside its JSON.`,
		];
	}
	const headings = new Set(
		parseMarkdown(page, pageFile)
			.children.filter((node): node is Heading => node.type === 'heading' && node.depth === 2)
			.map((heading) => writtenText(heading, page)),
	);
	// ballotTypesFileErrors found nothing wrong, so the file has its shape.
	const { ballotTypes } = parsed as BallotTypesFile;
	return ballotTypes
		.filter(({ name }) => !headings.has(name))
		.map(
			({ id, name }) =>
				`${pageFile} has no ## heading for ${id}, whose name is "${name}". Each ballot type's heading is its name.`,
		);
}
