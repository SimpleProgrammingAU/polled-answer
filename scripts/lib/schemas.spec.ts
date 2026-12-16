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
			changed(trace1, '0.2.0'),
			changed(trace2, '0.2.0'),
		]);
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
			"Nothing checks that a published schema version in packages/schemas hasn't changed, since the package release that published it can't be read: there's no origin/main or main. Fetch origin/main, or create main.",
		]);
	});

	it('says why nothing is checked in a shallow clone', () => {
		const repo = released();
		const clone = path.join(repo.root, 'clone');
		repo.git('clone', '--quiet', '--depth', '1', pathToFileURL(repo.root).href, clone);
		expect(publishedSchemaViolations(clone)).toEqual([
			"Nothing checks that a published schema version in packages/schemas hasn't changed, since the package release that published it can't be read: this is a shallow clone, whose history may stop after it. Fetch the whole history, with git fetch --unshallow.",
		]);
	});
});
