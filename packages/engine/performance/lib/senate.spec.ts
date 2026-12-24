// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The script that times the largest Senate state's count (performance/senate.ts), on a poll of a few ballots: what it prints, and that it loads nothing outside the archive CONTRIBUTING.md has it run from on a server, with no install.

// The AEC's file names.
// cspell:ignore formalpreferences

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readText, toPosix } from '../../../../scripts/lib/workspace.ts';
import { temporaryFile } from '../../testing/files.ts';
import { zipOf } from '../../testing/zips.ts';

const root = path.resolve(import.meta.dirname, '../../../..');
const script = path.join(root, 'packages/engine/performance/senate.ts');

// The paths that CONTRIBUTING.md's "The largest Senate state" archives.
function archivedPaths(): string[] {
	const contributing = readText(path.join(root, 'CONTRIBUTING.md'));
	const command = /git archive --output=engine\.tar HEAD (?<paths>.+)/v.exec(contributing);
	return command?.groups?.paths?.split(' ') ?? [];
}

// Runs the script on a zip, and gives what it prints, and each module it loads, by its URL.
function run(zip: string): { readonly printed: string[]; readonly loaded: string[] } {
	const mark = 'loads ';
	const program = `
		import { registerHooks } from 'node:module';
		registerHooks({
			load(url, context, nextLoad) {
				console.log(${JSON.stringify(mark)} + url);
				return nextLoad(url, context);
			},
		});
		process.argv[2] = ${JSON.stringify(zip)};
		await import(${JSON.stringify(pathToFileURL(script).href)});
	`;
	const output = execFileSync(process.execPath, ['--input-type=module', '--eval', program], {
		encoding: 'utf8',
	});
	const lines = output.trimEnd().split(/\r?\n/v);
	return {
		printed: lines.filter((line) => !line.startsWith(mark)),
		loaded: lines
			.filter((line) => line.startsWith(mark))
			.map((line) => line.slice(mark.length)),
	};
}

describe('performance/senate.ts', () => {
	it('times a count, loading only built-in modules and files in the archive CONTRIBUTING.md describes', () => {
		const csv = [
			'State,Division,Vote Collection Point Name, Vote Collection Point ID, Batch No, Paper No,A:Party,A:ONE One,A:TWO Two,UG:THREE Three',
			'NT,Solomon,Darwin,1,1,1,1',
			'NT,Solomon,Darwin,1,1,2,,2,3,1',
			'NT,Solomon,Darwin,1,1,3,1',
		].join('\n');
		const zip = zipOf([
			{ name: 'aec-senate-formalpreferences-31496-NT.csv', data: Buffer.from(csv) },
		]);
		const { printed, loaded } = run(
			temporaryFile('aec-senate-formalpreferences-31496-NT.zip', zip),
		);
		expect(printed).toEqual(
			expect.arrayContaining([
				'Poll: NT, 2 seats, 3 options, 3 ballots (2 different)',
				'Under 5 minutes: yes',
				'Elected: A:ONE One, UG:THREE Three',
			]),
		);

		const files = loaded
			.filter((url) => !url.startsWith('node:'))
			.map((url) => toPosix(path.relative(root, fileURLToPath(url))));
		expect(files).toContain('packages/engine/performance/senate.ts');
		expect(files).toContain('packages/engine/package.json');
		const archived = archivedPaths();
		const outside = files.filter((file) =>
			archived.every((each) => file !== each && !file.startsWith(`${each}/`)),
		);
		expect(outside).toStrictEqual([]);
	});
});
