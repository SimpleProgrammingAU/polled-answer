// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { ESLint, type Linter } from 'eslint';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { checkExamples, fenceProblem, type Verdict } from '../scripts/lib/examples.ts';

const root = path.resolve(import.meta.dirname, '..');

// The repository's own config, imported for the same reason as in determinism.spec.ts, with only the
// rules that read an example's fence or lint its code. None of them needs type information, so the
// fixtures can be linted at paths no tsconfig includes.
const eslint = new ESLint({
	cwd: root,
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => {
		return [
			'examples/fence',
			'tsdoc/syntax',
			'eqeqeq',
			'@typescript-eslint/no-restricted-imports',
		].includes(ruleId);
	},
});

async function messages(code: string): Promise<Linter.LintMessage[]> {
	const [result] = await eslint.lintText(`${code}\n`, {
		filePath: path.join(root, 'scripts', 'fixture.ts'),
	});
	return result?.messages ?? [];
}

async function ruleIds(code: string): Promise<string[]> {
	const found = await messages(code);
	const ids = found.map(({ ruleId }) => String(ruleId));
	return [...new Set(ids)].toSorted((a, b) => a.localeCompare(b));
}

function lines(...text: string[]): string {
	return text.join('\n');
}

// A function whose doc comment holds these lines, in the house style.
function documented(...comment: string[]): string {
	return lines(
		'/**',
		'Gives the answer.',
		'@returns Forty-two.',
		...comment,
		'*/',
		'export function answer(): number { return 42; }',
	);
}

// A class whose member's doc comment holds these lines, indented as a member's is.
function member(...comment: string[]): string {
	return lines(
		'/** Gives answers. */',
		'export class Answers {',
		'\t/**',
		'\tGives the answer.',
		...comment,
		'\t*/',
		'\tanswer(): number { return 42; }',
		'}',
		'export function answer(): number { return 42; }',
	);
}

// Code that lint reports as an `==` and the check as a comparison of a number with a string, so
// both show which line they read it on.
const planted = "answer() == '42';";

// Doc comments, each with an @example lint and the check accept or reject the same way.
const fences = [
	['a `ts` fence', documented('@example', '```ts', planted, '```'), true],
	['a `ts no-run` fence', documented('@example', '```ts no-run', planted, '```'), true],
	[
		'blank lines and spaces around the fence',
		documented('@example ', '', '\t', '```ts', planted, '``` ', ''),
		true,
	],
	["a member's fence that starts its line", member('\t@example', '```ts', planted, '```'), true],
	[
		'a line in the fence that starts with `@`',
		documented('@example', '```ts', 'const tag = `', '@since`;', planted, '```'),
		true,
	],
	// TSDoc rejects these, which lint's grammar and the check accept, since they both read a tag's
	// lines without their indent.
	["a member's indented fence", member('\t@example', '\t```ts', `\t${planted}`, '\t```'), true],
	["a fence on the tag's line", documented('@example ```ts', planted, '```'), true],
	['no fence', documented('@example', planted), false],
	['a fence in another language', documented('@example', '```js', planted, '```'), false],
	['another word after `ts`', documented('@example', '```ts ignore', planted, '```'), false],
	['text after the tag', documented('@example Answers.', '```ts', planted, '```'), false],
	['a fence that isn’t closed', documented('@example', '```ts', planted), false],
	['text after the fence', documented('@example', '```ts', planted, '```', 'More.'), false],
	['two fences', documented('@example', '```ts', planted, '```', '```ts', planted, '```'), false],
	// The processor would lint nothing, and the check would type-check and run nothing.
	['a fence of a blank line', documented('@example', '```ts', '', '```'), true],
	[
		'@example outside a doc comment',
		lines(
			'// @example',
			'/*',
			'@example',
			'```js',
			'*/',
			documented('@example', '```ts', planted, '```'),
		),
		true,
	],
	// Both count lines by `\n`, though ESLint and TypeScript count a line separator too.
	[
		'a line separator in a string before the comment',
		lines(
			"export const separator = '\u{2028}';",
			documented('@example', '```ts', planted, '```'),
		),
		true,
	],
] as const;

// Whether a fence was accepted, and the lines the planted code was reported on.
interface Reading {
	readonly accepted: boolean;
	readonly planted: number[];
}

describe('example fences', () => {
	let directory = '';
	let verdicts: Verdict[] = [];
	beforeAll(async () => {
		directory = mkdtempSync(path.join(tmpdir(), 'examples-'));
		mkdirSync(path.join(directory, 'packages'));
		mkdirSync(path.join(directory, 'scripts'));
		writeFileSync(
			path.join(directory, 'tsconfig.json'),
			JSON.stringify({
				compilerOptions: { strict: true, lib: ['esnext'], noEmit: true, types: [] },
				files: [],
			}),
		);
		for (const [index, [, text]] of fences.entries()) {
			writeFileSync(path.join(directory, 'scripts', `fence-${String(index)}.ts`), text);
		}
		verdicts = await checkExamples(directory);
	});
	afterAll(() => {
		rmSync(directory, { recursive: true });
	});

	// The grammar is written once (scripts/lib/examples.ts), and lint and the check read each tag with
	// the same comment parser, so they agree.
	it.each(fences.map((fence, index) => [...fence, index] as const))(
		'are read the same way by lint and the check: %s',
		async (_, text, accepted, index) => {
			const found = await messages(text);
			const lint: Reading = {
				accepted: found.every(
					({ ruleId }) => ruleId !== null && ruleId !== 'examples/fence',
				),
				planted: found.filter(({ ruleId }) => ruleId === 'eqeqeq').map(({ line }) => line),
			};
			const problems = verdicts
				.filter(({ name }) => name.startsWith(`scripts/fence-${String(index)}.ts:`))
				.flatMap((verdict) => verdict.problems);
			const check: Reading = {
				accepted: problems.every((problem) => !problem.endsWith(fenceProblem)),
				planted: problems
					.flatMap(
						(problem) =>
							/^line (?<line>\d+): TS2367 /v.exec(problem)?.groups?.line ?? [],
					)
					.map(Number),
			};
			const line = text.split('\n').findIndex((code) => code.trim() === planted);
			const expected = { accepted, planted: accepted && line !== -1 ? [line + 1] : [] };
			expect({ lint, check }).toStrictEqual({ lint: expected, check: expected });
		},
	);

	it.each([
		["a member's indented fence", member('\t@example', '\t```ts', '\tanswer();', '\t```')],
		["a fence on the tag's line", documented('@example ```ts', 'answer();', '```')],
	])('leaves TSDoc to reject %s', async (_, text) => {
		expect(await ruleIds(text)).toEqual(['tsdoc/syntax']);
	});
});

describe('example code lint', () => {
	it.each([
		[
			"a member's example whose fence starts its line",
			member('\t@example', '```ts', 'new Answers().answer(); // 42', '```'),
		],
		['a no-run example', documented('@example', '```ts no-run', 'answer();', '```')],
		[
			'an example that imports from a package',
			documented(
				'@example',
				'```ts',
				"import assert from 'node:assert/strict';",
				'assert.equal(answer(), 42);',
				'```',
			),
		],
	])('accepts %s', async (_, text) => {
		expect(await ruleIds(text)).toEqual([]);
	});

	it.each([
		[
			'an example whose code fails lint',
			documented('@example', '```ts', 'answer() == 42;', '```'),
			['eqeqeq'],
		],
		[
			'a no-run example whose code fails lint',
			documented('@example', '```ts no-run', 'answer() == 42;', '```'),
			['eqeqeq'],
		],
		[
			'an example with a relative import',
			documented(
				'@example',
				'```ts',
				"import { answer } from './answer.ts';",
				'answer(); // 42',
				'```',
			),
			['@typescript-eslint/no-restricted-imports'],
		],
		[
			'an example with an absolute import',
			documented(
				'@example',
				'```ts',
				"import { answer } from '/repo/answer.ts';",
				'answer(); // 42',
				'```',
			),
			['@typescript-eslint/no-restricted-imports'],
		],
	])('rejects %s', async (_, text, expected) => {
		expect(await ruleIds(text)).toEqual(expected);
	});
});
