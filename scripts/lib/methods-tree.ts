// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A small docs/methods/ that breaks no rule, for the specs of its checks to change.

import path from 'node:path';

import type { Reference, ReferencesFile } from '../../packages/api/src/method-files.ts';
import type { BaseFiles, MethodsFiles } from './methods.ts';
import { referencesPage } from './references.ts';

/** Files, each one's text by its path from the repository's root, or nothing for one that isn't there. */
export type FileTexts = Readonly<Record<string, string | undefined>>;

// The repository's root that the files sit in.
const root = path.resolve('/repo');

/**
Gives files where the branch left the main branch.
@param files - What's there.
@returns What reads them.
@example
```ts
const { files } = baseFrom({ 'docs/methods/criteria.md': '# Voting criteria' }); // ['docs/methods/criteria.md']
```
*/
export function baseFrom(files: FileTexts): BaseFiles {
	return { files: Object.keys(files), read: (file) => files[file] };
}

/** A main branch with nothing in docs/methods/. */
export const emptyBase = baseFrom({});

/**
Gives files as the checks read them.
@param files - The files. A path that ends in `/` is an empty directory.
@param pages - The pages in docs/ whose links are checked.
@param base - The files where the branch left the main branch, or why they can't be read.
@returns What lists and reads them.
@example
```ts
const text = filesFrom({ 'docs/methods/criteria.md': '# Voting criteria' }).read('docs/methods/criteria.md'); // '# Voting criteria'
```
*/
export function filesFrom(
	files: FileTexts,
	pages: readonly string[] = [],
	base: BaseFiles | string = emptyBase,
): MethodsFiles {
	return {
		list: (directory) => {
			const prefix = `${directory}/`;
			const found = new Map<string, boolean>();
			const inside = Object.keys(files).filter((name) => name.startsWith(prefix));
			for (const file of inside) {
				const [name = '', ...rest] = file.slice(prefix.length).split('/');
				if (name !== '') {
					found.set(name, rest.length === 0);
				}
			}
			return [...found].map(([name, isFile]) => ({ name, isFile: () => isFile }));
		},
		read: (file) => files[file],
		pages,
		root,
		base,
	};
}

/**
Writes version 1 of the ballot types' page.
@param lines - Each line after the title and the blank line under it.
@returns Its Markdown.
@example
```ts
page('## Ranked'); // '# Ballot types, version 1\n\n## Ranked'
```
*/
export function page(...lines: string[]): string {
	return ['# Ballot types, version 1', '', ...lines].join('\n');
}

/** Felsenthal (2012), the reference list's first, which Plurality's catalogue entry cites. */
export const felsenthal = {
	/** Its identifier. */
	id: 'felsenthal-2012',
	/** What kind of work it is. */
	type: 'book',
	/** Who wrote it. */
	authors: [{ family: 'Felsenthal', given: 'Dan S.' }],
	/** When it was published. */
	year: 2012,
	/** Its title. */
	title: 'Paradoxes',
	/** Who published it. */
	publisher: 'Springer',
} satisfies Reference;

/** The reference list. */
export const list: ReferencesFile = {
	references: [
		felsenthal,
		{
			id: 'tideman-1995',
			type: 'article',
			authors: [{ family: 'Tideman', given: 'Nicolaus' }],
			year: 1995,
			title: 'The single transferable vote',
			containerTitle: 'Journal of Economic Perspectives',
			volume: '9',
			pages: '27–38',
		},
		{
			id: 'black-1958',
			type: 'book',
			authors: [{ family: 'Black', given: 'Duncan' }],
			year: 1958,
			title: 'The theory of committees and elections',
			publisher: 'Cambridge University Press',
		},
	],
};

/** Plurality's catalogue entry, which elects one. */
export const plurality = {
	/** Its name. */
	name: 'Plurality',
	/** Its method family. */
	family: 'plurality',
	/** The ballot type it counts. */
	ballotType: 'single-choice',
	/** Whether it fills one seat or several. */
	elects: 'one',
	/** Its verdicts. */
	criteria: [
		{
			criterion: 'condorcet-winner-criterion',
			passes: false,
			sources: [{ reference: 'felsenthal-2012', at: 'p. 52' }],
		},
	],
	/** The parameters it's expected to add. */
	expectedParameters: [],
};

/** Australian Senate STV's catalogue entry, which elects several. */
export const senate = {
	/** Its name. */
	name: 'Australian Senate STV',
	/** Its method family. */
	family: 'stv',
	/** The ballot type it counts. */
	ballotType: 'ranked',
	/** Whether it fills one seat or several. */
	elects: 'several',
	/** Whether it's proportional. */
	proportional: {
		/** Whether it is. */
		value: true,
		/** The citations that support it. */
		sources: [{ reference: 'tideman-1995' }],
	},
	/** Its verdicts. */
	criteria: [],
	/** The parameters it's expected to add. */
	expectedParameters: [{ id: 'seats', name: 'Seats', kind: 'size' }],
};

/** A docs/methods/ that breaks no rule, whose criteria page links to the reference it alone cites. */
export const tree: Readonly<Record<string, string>> = {
	'docs/methods/ballot-types/1.json': JSON.stringify({
		parameters: [{ id: 'marked', name: 'Options marked', kind: 'count' }],
		ballotTypes: [
			{ id: 'single-choice', name: 'Single choice', parameters: [] },
			{ id: 'ranked', name: 'Ranked', parameters: ['marked'] },
		],
	}),
	'docs/methods/ballot-types/1.md': page('## Single choice', '', '## Ranked'),
	'docs/methods/families/plurality.json': '{ "name": "Plurality voting" }',
	'docs/methods/families/plurality.md': '# Plurality voting\n\nThe most marks win.',
	'docs/methods/families/stv.json': '{ "name": "Single transferable vote" }',
	'docs/methods/families/stv.md': '# Single transferable vote',
	'docs/methods/criteria.md':
		'# Voting criteria\n\n## Condorcet winner criterion\n\n_For voting methods that elect one._\n\nAs [Black (1958)](references.md#black-1958) put it.',
	'docs/methods/datasets.md':
		'# Golden datasets\n\n## Burlington mayoral election, 2009\n\nIts ballots have a Condorcet winner.',
	'docs/methods/references.json': JSON.stringify(list),
	'docs/methods/references.md': referencesPage(list),
	'docs/methods/specs/plurality/method.json': JSON.stringify(plurality),
	'docs/methods/specs/au-stv-senate/method.json': JSON.stringify(senate),
};

/** The pages in {@link tree} whose links are checked. */
export const pages = ['docs/methods/criteria.md', 'docs/methods/references.md'];

/**
Gives {@link tree} with some files changed.
@param files - The files to change or add. One that's `undefined` is left out.
@returns Every file that's left.
@example
```ts
const isLeftOut = !Object.hasOwn(treeWith({ 'docs/methods/criteria.md': undefined }), 'docs/methods/criteria.md'); // true
```
*/
export function treeWith(files: FileTexts): Readonly<Record<string, string>> {
	return Object.fromEntries(
		Object.entries({ ...tree, ...files }).filter(
			(each): each is [string, string] => each[1] !== undefined,
		),
	);
}
