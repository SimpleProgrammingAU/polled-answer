// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable local/citations -- This spec's strings cite the fixture repository in eslint/fixtures/repository, not this one. */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import markdown from '@eslint/markdown';
import { Linter } from 'eslint';
import { describe, expect, it, onTestFinished } from 'vitest';

import { citations } from './citations.ts';

const fixture = path.join(import.meta.dirname, 'fixtures', 'repository');

function source(...lines: string[]): string {
	return `${lines.join('\n')}\n`;
}

// Lints code, or Markdown when `file` ends `.md`, as though it were `file` in the repository at
// `root`.
function messages(text: string, file = 'src/fixture.js', root = fixture): Linter.LintMessage[] {
	const linter = new Linter({ cwd: root });
	const local = { rules: { citations: citations(root) } };
	const config: Linter.Config[] = [
		{
			files: ['**/*.js'],
			plugins: { local },
			rules: { 'local/citations': 'error' },
		},
		{
			files: ['**/*.md'],
			plugins: { markdown, local },
			language: 'markdown/gfm',
			rules: { 'local/citations': 'error' },
		},
	];
	return linter.verify(text, config, path.join(root, file));
}

function messageIds(text: string, file?: string, root?: string): (string | undefined)[] {
	return messages(text, file, root).map((message) => message.messageId);
}

describe('citations in code', () => {
	it.each([
		['an ADR', '// See ADR 0001.'],
		['a list of ADRs', '// See ADRs 0001 and 0002.'],
		['a longer list of ADRs', '/* ADRs 0001, 0002, and 0001 */'],
		['a section by its heading', '// docs/guide.md, "Running"'],
		['a section by its heading, with its path as code', '// `docs/guide.md`, "Running"'],
		['a heading with code in it', '// docs/guide.md, "The `check` script"'],
		[
			'a heading with code in it, without its backticks',
			'// docs/guide.md, "The check script"',
		],
		['a heading in a file outside docs', '// README.md, "Getting started"'],
		['an ADR in a string', "const a = 'ADR 0001';"],
		[
			'a heading in a string with escaped quotes',
			String.raw`const a = "docs/guide.md, \"Running\"";`,
		],
		['an ADR in a template literal', 'const a = `${b} (ADR 0002)`;'],
		['a heading in a template literal', 'const a = `docs/guide.md, "Running" ${b}`;'],
	])('accepts %s', (_description, text) => {
		expect(messageIds(text)).toEqual([]);
	});

	it.each([
		['a comment', '// Cite an ADR as `ADR 9999`, and a section as `roadmap §3`.'],
		['a string', 'const a = \'Cite `docs/gone.md, "Gone"`.\';'],
		['a template literal', 'const a = `${b} cites \\`ADR 9999\\`.`;'],
		['a double-backtick span', '// ``docs/gone.md, "The `check` script"``'],
	])("doesn't check a citation quoted in a code span in %s", (_description, text) => {
		expect(messageIds(text)).toEqual([]);
	});

	it("doesn't check a path on its own", () => {
		expect(messageIds('// See docs/gone.md.')).toEqual([]);
	});

	it("doesn't join comments a blank line apart", () => {
		expect(messageIds('// See ADRs 0001\n\n// and 0003.')).toEqual([]);
	});

	it.each([
		['a missing ADR', '// ADR 0003', ['missingAdr']],
		['a missing ADR in a list', '// ADRs 0001 and 0003', ['missingAdr']],
		['an ADR number without four digits', '// ADR 1', ['adrDigits']],
		['an ADR number with five digits', '// ADR 00001', ['adrDigits']],
		['a missing file', '// docs/gone.md, "Running"', ['missingFile']],
		['a missing heading', '// docs/guide.md, "Gone"', ['missingHeading']],
		['a heading in the wrong case', '// docs/guide.md, "running"', ['missingHeading']],
		['a numbered section', '// roadmap §1', ['sectionInCode']],
		['a numbered section of the threat model', '// threat model §1', ['sectionInCode']],
		['a numbered section with no doc', '// §1', ['sectionInCode']],
		['a missing ADR in a string', "const a = '(ADR 0003)';", ['missingAdr']],
		['a numbered section in a string', "const a = '(roadmap §1)';", ['sectionInCode']],
		['a missing ADR in a template literal', 'const a = `ADR 0003 ${b}`;', ['missingAdr']],
		['a missing ADR after an expression', 'const a = `${b} ADR 0003`;', ['missingAdr']],
		['a heading partly in a code span', '// `docs/guide.md`, "Gone"', ['missingHeading']],
		[
			'a missing ADR in a list that wraps a line',
			'// See ADRs 0001\n// and 0003.',
			['missingAdr'],
		],
		[
			"a missing ADR in a directive's reason",
			'// eslint-disable-next-line local/citations -- See ADR 0003.\n// ADR 0004',
			['missingAdr'],
		],
	])('rejects %s', (_description, text, expected) => {
		expect(messageIds(text)).toEqual(expected);
	});

	it('reports where the citation is', () => {
		expect(messages('const a = 1;\n// See ADRs 0001 and 0003.')).toMatchObject([
			{ line: 2, column: 22, endLine: 2, endColumn: 26 },
		]);
	});

	it('reports where the citation is in a list that wraps a line', () => {
		expect(messages('// See ADRs 0001\n\t// and 0003.')).toMatchObject([
			{ line: 2, column: 9, endLine: 2, endColumn: 13 },
		]);
	});
});

describe('citations in Markdown', () => {
	it.each([
		['an ADR', 'See ADR 0001.'],
		['an ADR as a link', '[ADR 0002](adr/0002-second-decision.md)'],
		['a section by its heading', 'See docs/guide.md, "Running".'],
		['a numbered section as a link', '[roadmap §1](roadmap.md#1-goals)'],
		['a numbered section as emphasised link text', '[_roadmap §1_](roadmap.md#1-goals)'],
		[
			'a numbered section as a reference',
			source('[roadmap §1][]', '', '[roadmap §1]: roadmap.md'),
		],
		['a quoted citation', 'Cite an ADR as `ADR 9999`, and a section as `roadmap §3`.'],
	])('accepts %s', (_description, text) => {
		expect(messageIds(text, 'docs/page.md')).toEqual([]);
	});

	it.each([
		['a missing ADR', 'See ADR 0003.', ['missingAdr']],
		['a missing ADR as link text', '[ADR 0003](adr/0003-third.md)', ['missingAdr']],
		['a missing heading', 'See docs/guide.md, "Gone".', ['missingHeading']],
		['a numbered section', 'See roadmap §1.', ['sectionInMarkdown']],
		['a numbered section with no doc', 'See §1.', ['sectionInMarkdown']],
		['a numbered section after a link', '[Roadmap](roadmap.md), §1.', ['sectionInMarkdown']],
	])('rejects %s', (_description, text, expected) => {
		expect(messageIds(text, 'docs/page.md')).toEqual(expected);
	});

	it('reports where the citation is', () => {
		expect(messages('# Title\n\nSee ADR 0003.', 'docs/page.md')).toMatchObject([
			{ line: 3, column: 9, endLine: 3, endColumn: 13 },
		]);
	});
});

describe('citations, as files change', () => {
	it('reads the cited file as it is when linting, so a renamed heading fails', () => {
		const root = mkdtempSync(path.join(tmpdir(), 'citations-'));
		onTestFinished(() => {
			rmSync(root, { recursive: true });
		});
		cpSync(fixture, root, { recursive: true });
		const comment = '// docs/guide.md, "Running"';
		expect(messageIds(comment, 'src/fixture.js', root)).toEqual([]);

		const guide = path.join(root, 'docs', 'guide.md');
		writeFileSync(guide, readFileSync(guide, 'utf8').replace('## Running', '## Run'));
		expect(messageIds(comment, 'src/fixture.js', root)).toEqual(['missingHeading']);
	});
});
