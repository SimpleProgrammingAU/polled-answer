// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
	documentedCode,
	documentedFilesIn,
	ignored,
	packageChangelog,
	packageName,
	packagesWithSources,
	packageVersion,
	readText,
	toPosix,
	tsconfigsIn,
	withoutByteOrderMark,
	workspacePackages,
} from './workspace.ts';

const root = path.resolve(import.meta.dirname, '..', '..');

// The byte-order mark an editor can start a UTF-8 file with.
const byteOrderMark = String.fromCodePoint(0xfe_ff);

// A temporary repository holding these files, each empty, and a `packages` folder.
function workspace(...files: string[]): string {
	const directory = mkdtempSync(path.join(tmpdir(), 'workspace-'));
	onTestFinished(() => {
		rmSync(directory, { recursive: true });
	});
	mkdirSync(path.join(directory, 'packages'));
	for (const file of files) {
		mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
		writeFileSync(path.join(directory, file), '');
	}
	return directory;
}

describe('withoutByteOrderMark', () => {
	it.each([
		['one mark', `${byteOrderMark}# Changelog\n`],
		['two marks, as lint drops', `${byteOrderMark}${byteOrderMark}# Changelog\n`],
	])('drops every mark from text that starts with %s', (_, text) => {
		expect(withoutByteOrderMark(text)).toBe('# Changelog\n');
	});

	it.each([
		['no mark', '# Changelog\n'],
		['a mark after its first character', `#${byteOrderMark} Changelog\n`],
		['nothing', ''],
	])('keeps text with %s as it is', (_, text) => {
		expect(withoutByteOrderMark(text)).toBe(text);
	});
});

describe('readText', () => {
	it.each([
		['with a byte-order mark', `${byteOrderMark}{ "version": "1.0.0" }\n`],
		['without one', '{ "version": "1.0.0" }\n'],
	])('reads a file saved %s as its text after any mark', (_, saved) => {
		const file = path.join(workspace(), 'package.json');
		writeFileSync(file, saved);
		expect(readText(file)).toBe('{ "version": "1.0.0" }\n');
	});
});

describe('workspacePackages', () => {
	it('lists the repository’s packages', () => {
		expect(workspacePackages(root)).toEqual([
			'api',
			'design-system',
			'engine',
			'schemas',
			'verifier',
			'website',
		]);
	});

	it('skips a stray file and a folder without a package.json', () => {
		const directory = workspace(
			'packages/web/package.json',
			'packages/api/package.json',
			'packages/leftover/coverage/index.html',
			'packages/.DS_Store',
		);
		expect(workspacePackages(directory)).toEqual(['api', 'web']);
	});
});

describe('packageVersion', () => {
	it("reads a package's version from its package.json", () => {
		expect(packageVersion(path.join(root, 'packages', 'api'))).toMatch(/^\d+\.\d+\.\d+/v);
	});

	it.each(['{}', '{ "version": 1 }'])("reads '' from a package.json of %s", (manifest) => {
		const directory = workspace();
		writeFileSync(path.join(directory, 'package.json'), manifest);
		expect(packageVersion(directory)).toBe('');
	});

	it('reads the version from a package.json saved with a byte-order mark', () => {
		const directory = workspace();
		writeFileSync(
			path.join(directory, 'package.json'),
			`${byteOrderMark}{ "version": "1.0.0" }`,
		);
		expect(packageVersion(directory)).toBe('1.0.0');
	});
});

describe('packageName', () => {
	it("reads a package's name from its package.json", () => {
		expect(packageName(path.join(root, 'packages', 'api'))).toBe('@polledanswer/api');
	});

	it.each(['{}', '{ "name": 1 }'])("reads '' from a package.json of %s", (manifest) => {
		const directory = workspace();
		writeFileSync(path.join(directory, 'package.json'), manifest);
		expect(packageName(directory)).toBe('');
	});
});

describe('packageChangelog', () => {
	it("reads a package's CHANGELOG.md", () => {
		const directory = workspace();
		writeFileSync(path.join(directory, 'CHANGELOG.md'), '# Changelog\n');
		expect(packageChangelog(directory)).toBe('# Changelog\n');
	});

	it('reads one saved with a byte-order mark without it', () => {
		const directory = workspace();
		writeFileSync(path.join(directory, 'CHANGELOG.md'), `${byteOrderMark}# Changelog\n`);
		expect(packageChangelog(directory)).toBe('# Changelog\n');
	});

	it('reads nothing from a package without one', () => {
		expect(packageChangelog(workspace())).toBeUndefined();
	});
});

describe('packagesWithSources', () => {
	it('lists the packages with a src, but not one without, or a folder that isn’t a package', () => {
		const directory = workspace(
			'packages/web/package.json',
			'packages/web/src/app.ts',
			'packages/cli/package.json',
			'packages/cli/scripts/build.ts',
			'packages/leftover/src/app.ts',
		);
		expect(packagesWithSources(directory)).toEqual(['packages/web']);
	});
});

describe('tsconfigsIn', () => {
	it.each([
		['only a tsconfig.json', ['tsconfig.json', 'src/app.ts'], ['tsconfig.json']],
		[
			'a tsconfig.src.json, but no src',
			['tsconfig.json', 'tsconfig.src.json'],
			['tsconfig.json'],
		],
		[
			'a tsconfig.src.json and a src',
			['tsconfig.json', 'tsconfig.src.json', 'src/app.ts'],
			['tsconfig.json', 'tsconfig.src.json'],
		],
	])('lists a directory with %s', (_, files, tsconfigs) => {
		const directory = workspace(...files);
		expect(tsconfigsIn(directory)).toEqual(
			tsconfigs.map((tsconfig) => toPosix(path.join(directory, tsconfig))),
		);
	});

	// The sources of the engine, the schemas package and the verifier must run unchanged in Node and
	// in a browser, so a tsconfig.src.json checks them without Node's types. The website's and the
	// design system's leaves out what browsers still in use lack. tsconfigsIn names it only if it's
	// there, so losing one would quietly drop that check.
	it.each(['engine', 'schemas', 'verifier', 'website', 'design-system'])(
		'keeps a tsconfig.src.json for packages/%s',
		(name) => {
			expect(existsSync(path.join(root, 'packages', name, 'tsconfig.src.json'))).toBe(true);
		},
	);
});

describe('ignored', () => {
	it("lists what .gitignore ignores, as ESLint reads it, then lint's fixtures", () => {
		const directory = workspace();
		writeFileSync(path.join(directory, '.gitignore'), 'build\n/coverage\n!kept.ts\n');
		expect(ignored(directory)).toEqual([
			'**/build',
			'coverage',
			'!**/kept.ts',
			'eslint/fixtures/**',
		]);
	});

	it("lists only lint's fixtures without a .gitignore", () => {
		expect(ignored(workspace())).toEqual(['eslint/fixtures/**']);
	});
});

// Which of some files globs match.
function matched(globs: readonly string[]): string[] {
	return [
		'eslint/rule.ts',
		'scripts/lib/tool.mts',
		'packages/web/src/app.ts',
		'packages/web/scripts/build.js',
		'packages/web/test/app.ts',
		'packages/web/vitest.config.ts',
		'docs/notes.md',
	].filter((file) => globs.some((glob) => path.matchesGlob(file, glob)));
}

describe('documentedCode', () => {
	it("globs the tooling's code, then each package's sources and scripts", () => {
		const directory = workspace('packages/web/package.json');
		const code = documentedCode(directory);
		expect(code.map(({ versionedBy, files }) => [versionedBy, matched(files)])).toEqual([
			['.', ['eslint/rule.ts', 'scripts/lib/tool.mts']],
			['packages/web', ['packages/web/src/app.ts', 'packages/web/scripts/build.js']],
		]);
	});

	it('lists the directories that the globs are for', () => {
		const code = documentedCode(workspace('packages/web/package.json'));
		expect(code.map(({ directories }) => directories)).toEqual([
			['eslint', 'scripts'],
			['packages/web/src', 'packages/web/scripts'],
		]);
	});
});

describe('documentedFilesIn', () => {
	it("lists the repository's documented code, leaving out specs", async () => {
		const files = await documentedFilesIn(root);
		expect(files).toContainEqual({
			file: 'packages/api/src/port.ts',
			tsconfig: 'packages/api/tsconfig.json',
		});
		expect(files.filter(({ file }) => file.includes('.spec.'))).toStrictEqual([]);
	});

	it.each([
		[
			'with a .gitignore',
			'build\n!eslint/build/kept.ts\n*.generated.ts\n!kept.generated.ts\n',
			['eslint/kept.generated.ts'],
		],
		[
			'without one',
			undefined,
			[
				'eslint/build/kept.ts',
				'eslint/build/output.ts',
				'eslint/kept.generated.ts',
				'eslint/output.generated.ts',
			],
		],
	])(
		"leaves out lint's fixtures, specs and other files, and what .gitignore ignores, %s",
		async (_, gitignore, generated) => {
			const directory = workspace(
				'eslint/rule.ts',
				'eslint/.hidden.ts',
				'eslint/rule.spec.ts',
				'eslint/rule.spec.js',
				'eslint/helper.spec.mjs',
				'scripts/tool.spec.cjs',
				'eslint/sample_jsdoc-example.ts',
				'eslint/fixtures/broken.ts',
				'eslint/notes.md',
				'eslint/build/output.ts',
				'eslint/build/kept.ts',
				'eslint/output.generated.ts',
				'eslint/kept.generated.ts',
				'scripts/lib/tool.mts',
			);
			if (gitignore !== undefined) {
				writeFileSync(path.join(directory, '.gitignore'), gitignore);
			}
			const files = await documentedFilesIn(directory);
			expect(files.map(({ file }) => file)).toStrictEqual(
				[
					'eslint/.hidden.ts',
					...generated,
					'eslint/rule.ts',
					'scripts/lib/tool.mts',
				].toSorted((a, b) => a.localeCompare(b)),
			);
		},
	);

	it("gives a package's sources its tsconfig.src.json, when it has one, and the rest its tsconfig.json", async () => {
		const directory = workspace(
			'tsconfig.json',
			'eslint/rule.ts',
			'packages/engine/package.json',
			'packages/engine/tsconfig.json',
			'packages/engine/tsconfig.src.json',
			'packages/engine/src/tally.ts',
			'packages/engine/scripts/build.ts',
			'packages/api/package.json',
			'packages/api/tsconfig.json',
			'packages/api/src/app.ts',
		);
		expect(await documentedFilesIn(directory)).toStrictEqual([
			{ file: 'eslint/rule.ts', tsconfig: 'tsconfig.json' },
			{ file: 'packages/api/src/app.ts', tsconfig: 'packages/api/tsconfig.json' },
			{ file: 'packages/engine/src/tally.ts', tsconfig: 'packages/engine/tsconfig.src.json' },
			{ file: 'packages/engine/scripts/build.ts', tsconfig: 'packages/engine/tsconfig.json' },
		]);
	});
});
