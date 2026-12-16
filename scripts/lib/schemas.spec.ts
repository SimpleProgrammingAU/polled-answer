// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { publishedSchemaViolations } from './schemas.ts';
import { temporaryRepo, type TemporaryRepo } from './temporary-repo.ts';

const manifestFile = 'packages/schemas/package.json';
const trace1 = 'packages/schemas/trace/1.json';
const trace2 = 'packages/schemas/trace/2.json';
const receipt1 = 'packages/schemas/receipt/1.json';

// The schemas package's package.json at a version.
function manifest(version: string, description = 'The schemas.'): string {
	return `${JSON.stringify({ name: '@polledanswer/schemas', version, description })}\n`;
}

function changed(file: string, version = '0.1.0'): string {
	return `${file} isn't byte for byte the file that @polledanswer/schemas ${version} published. A published schema version never changes: put it back, and make the change in a new version beside it (docs/versioning.md, "Schema versions").`;
}

function gone(file: string, version = '0.1.0'): string {
	return `${file} is gone, though @polledanswer/schemas ${version} published it. No schema version is ever removed, because verifiers keep supporting every one (docs/versioning.md, "Schema versions").`;
}

// A repository whose main branch has merged trace schema v1, and not released it.
function unreleased(): TemporaryRepo {
	const repo = temporaryRepo();
	repo.commit({ 'README.md': 'A repository.\n' });
	repo.merge({ [manifestFile]: manifest('0.0.0'), [trace1]: '{ "a": 1 }\n' });
	return repo;
}

// The same repository once it has merged the release PR for 0.1.0.
function released(): TemporaryRepo {
	const repo = unreleased();
	repo.merge({ [manifestFile]: manifest('0.1.0') });
	return repo;
}

// The same repository on a branch that left the main branch before the release, so its trace schema
// v1 is the draft before the released one.
function behind(): TemporaryRepo {
	const repo = unreleased();
	repo.git('branch', 'a-branch');
	repo.merge({ [trace1]: '{ "a": 2 }\n', [trace2]: '{ "b": 1 }\n' });
	repo.merge({ [manifestFile]: manifest('0.1.0') });
	repo.git('switch', '--quiet', 'a-branch');
	return repo;
}

describe('publishedSchemaViolations', () => {
	it('lets a schema version change until a package release publishes it', () => {
		const repo = unreleased();
		repo.merge({ [trace1]: '{ "a": 2 }\n' });
		repo.write({ [trace1]: '{ "a": 3 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it('lets the release PR that publishes a schema version pass', () => {
		const repo = unreleased();
		repo.git('switch', '--quiet', '--create', 'a-release');
		repo.commit({ [manifestFile]: manifest('0.1.0') });
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it('finds nothing wrong with a published schema version as it was', () => {
		const repo = released();
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it.each([
		['a value', '{ "a": 2 }\n'],
		['only its spacing', '{"a":1}\n'],
		['only its line ending', '{ "a": 1 }\r\n'],
		['only a byte-order mark', `${String.fromCodePoint(0xfe_ff)}{ "a": 1 }\n`],
	])('rejects a change to a published schema version of %s', (_, text) => {
		const repo = released();
		repo.write({ [trace1]: text });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1)]);
	});

	it('rejects a published schema version that a branch has changed and committed', () => {
		const repo = released();
		repo.git('switch', '--quiet', '--create', 'a-branch');
		repo.commit({ [trace1]: '{ "a": 2 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1)]);
	});

	it('rejects a change that the main branch has merged since', () => {
		const repo = released();
		repo.merge({ [trace1]: '{ "a": 2 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1)]);
	});

	it('rejects a published schema version that has gone', () => {
		const repo = released();
		repo.write({ [trace1]: undefined });
		expect(publishedSchemaViolations(repo.root)).toEqual([gone(trace1)]);
	});

	it('lets a schema version merged since the release change until the next one', () => {
		const repo = released();
		repo.merge({ [trace2]: '{ "b": 1 }\n' });
		// The package.json changes too, but not its version, so this isn't a release.
		repo.merge({ [manifestFile]: manifest('0.1.0', 'Every schema.') });
		repo.write({ [trace2]: '{ "b": 2 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
		repo.merge({ [manifestFile]: manifest('0.2.0', 'Every schema.') });
		repo.write({ [trace1]: '{ "a": 2 }\n', [trace2]: '{ "b": 3 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([
			changed(trace1, '0.1.0'),
			changed(trace2, '0.2.0'),
		]);
	});

	it('goes by the release that published a schema version, whatever a later one holds', () => {
		const repo = released();
		repo.merge({ [trace1]: '{ "a": 2 }\n' });
		repo.merge({ [manifestFile]: manifest('0.2.0') });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1, '0.1.0')]);
		repo.write({ [trace1]: '{ "a": 1 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it('goes by the merge that released a version, not the commit that bumped it', () => {
		const repo = unreleased();
		repo.git('switch', '--quiet', '--create', 'a-release');
		repo.commit({ [manifestFile]: manifest('0.1.0') });
		repo.git('switch', '--quiet', 'main');
		repo.merge({ [trace1]: '{ "a": 2 }\n' });
		repo.git('switch', '--quiet', 'a-release');
		repo.git('merge', '--quiet', '--message', 'Update', 'main');
		repo.git('switch', '--quiet', '--create', 'a-stacked-branch');
		repo.git('switch', '--quiet', 'main');
		repo.git('merge', '--quiet', '--no-ff', '--message', 'Release', 'a-release');
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
		repo.write({ [trace1]: '{ "a": 1 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1)]);
		// A branch stacked on the release branch holds the file as it was released, but not the release.
		repo.write({ [trace1]: '{ "a": 2 }\n' });
		repo.git('switch', '--quiet', 'a-stacked-branch');
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it('lets a branch change what its merged parent added after the release', () => {
		const repo = unreleased();
		repo.git('switch', '--quiet', '--create', 'a-parent');
		repo.commit({ [trace2]: '{ "b": 1 }\n' });
		repo.git('switch', '--quiet', 'main');
		repo.merge({ [manifestFile]: manifest('0.1.0') });
		repo.git('switch', '--quiet', 'a-parent');
		repo.git('merge', '--quiet', '--message', 'Update', 'main');
		repo.git('switch', '--quiet', '--create', 'a-stacked-branch');
		repo.git('switch', '--quiet', 'main');
		repo.git('merge', '--quiet', '--no-ff', '--message', 'Merge', 'a-parent');
		repo.git('switch', '--quiet', 'a-stacked-branch');
		repo.write({ [trace1]: '{ "a": 2 }\n', [trace2]: '{ "b": 2 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1)]);
	});

	describe('on a branch that left the main branch before the release', () => {
		const mergeFirst =
			' This branch left the main branch before that release, so merge the main branch in first.';

		it('finds nothing wrong when the branch is only behind', () => {
			const repo = behind();
			expect(publishedSchemaViolations(repo.root)).toEqual([]);
			repo.commit({ 'README.md': 'Another change.\n' });
			expect(publishedSchemaViolations(repo.root)).toEqual([]);
		});

		it('rejects a change that the branch makes to a schema version published since', () => {
			const repo = behind();
			repo.commit({ [trace1]: '{ "a": 3 }\n', [trace2]: '{ "b": 2 }\n' });
			expect(publishedSchemaViolations(repo.root)).toEqual([
				`${changed(trace1)}${mergeFirst}`,
				`${changed(trace2)}${mergeFirst}`,
			]);
		});

		it('rejects a schema version published since that the branch removes', () => {
			const repo = behind();
			repo.commit({ [trace1]: undefined });
			expect(publishedSchemaViolations(repo.root)).toEqual([`${gone(trace1)}${mergeFirst}`]);
		});

		it('lets the branch make the same change as the release', () => {
			const repo = behind();
			repo.commit({ [trace1]: '{ "a": 2 }\n' });
			expect(publishedSchemaViolations(repo.root)).toEqual([]);
		});
	});

	it('finds nothing published by a package.json with no version', () => {
		const repo = unreleased();
		repo.merge({ [manifestFile]: '{}\n' });
		repo.write({ [trace1]: '{ "a": 2 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it('starts again after the package was away', () => {
		const repo = unreleased();
		repo.merge({ [manifestFile]: undefined });
		repo.merge({ [manifestFile]: manifest('0.1.0') });
		repo.write({ [trace1]: '{ "a": 2 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(trace1)]);
	});

	it('checks every format, and only the schema files', () => {
		const repo = unreleased();
		repo.merge({
			[manifestFile]: manifest('0.1.0'),
			[receipt1]: '{}\n',
			'packages/schemas/tsconfig.json': '{}\n',
			'packages/schemas/src/trace/1.ts': 'export type Trace = string;\n',
		});
		repo.write({
			[receipt1]: '{ "a": 1 }\n',
			'packages/schemas/tsconfig.json': '{ "files": [] }\n',
			'packages/schemas/src/trace/1.ts': 'export type Trace = number;\n',
		});
		expect(publishedSchemaViolations(repo.root)).toEqual([changed(receipt1)]);
	});

	it('finds nothing published before the package exists', () => {
		const repo = temporaryRepo();
		repo.commit({ 'README.md': 'A repository.\n' });
		repo.write({ [manifestFile]: manifest('0.1.0'), [trace1]: '{ "a": 1 }\n' });
		expect(publishedSchemaViolations(repo.root)).toEqual([]);
	});

	it('says why nothing is checked when the main branch can’t be found', () => {
		const repo = released();
		repo.git('branch', '--move', 'trunk');
		expect(publishedSchemaViolations(repo.root)).toEqual([
			"Nothing checks that a published schema version in packages/schemas hasn't changed, since the package releases that published them can't be read: there's no origin/main or main. Fetch origin/main, or create main.",
		]);
	});

	it('says why nothing is checked in a shallow clone', () => {
		const repo = released();
		const clone = path.join(repo.root, 'clone');
		repo.git('clone', '--quiet', '--depth', '1', pathToFileURL(repo.root).href, clone);
		expect(publishedSchemaViolations(clone)).toEqual([
			"Nothing checks that a published schema version in packages/schemas hasn't changed, since the package releases that published them can't be read: this is a shallow clone, whose history may stop after them. Fetch the whole history, with git fetch --unshallow.",
		]);
	});
});
