// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable local/citations -- This spec's strings cite the fixture repository in eslint/fixtures/repository, not this one. */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { citations } from './citations.ts';
import { fixtureRoot, lintInFixture, source } from './fixture-repo.ts';

// Lints code, or Markdown when `file` ends `.md`, as though it were `file` in the repository at
// `root`.
function messageIds(
	text: string,
	file = 'src/fixture.js',
	root = fixtureRoot,
): (string | undefined)[] {
	const rules = { citations: citations(root) };
	return lintInFixture(text, file, rules, root).map((message) => message.messageId);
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
		[
			'a heading in a string with escaped quotes',
			String.raw`const a = "docs/guide.md, \"Running\"";`,
		],
	])('accepts %s', (_description, text) => {
		expect(messageIds(text)).toEqual([]);
	});

	it("doesn't check a path on its own", () => {
		expect(messageIds('// See docs/gone.md.')).toEqual([]);
	});

	it.each([
		['a missing ADR', '// ADR 0003', ['missingAdr']],
		['a missing ADR in a list', '// ADRs 0001 and 0003', ['missingAdr']],
		['an ADR number without four digits', '// ADR 1', ['adrDigits']],
		['an ADR number with five digits', '// ADR 00001', ['adrDigits']],
		['a missing file', '// docs/gone.md, "Running"', ['missingFile']],
		['a missing heading', '// docs/guide.md, "Gone"', ['missingHeading']],
		[
			'a missing heading, with its path as code',
			'// `docs/guide.md`, "Gone"',
			['missingHeading'],
		],
		['a heading in the wrong case', '// docs/guide.md, "running"', ['missingHeading']],
		[
			'a missing heading with a numbered section in it',
			'// docs/guide.md, "Running §1"',
			['missingHeading'],
		],
		['a numbered section', '// roadmap §1', ['sectionByHeading']],
		['a numbered section of the threat model', '// threat model §1', ['sectionByHeading']],
		['a numbered section with no doc', '// §1', ['sectionByHeading']],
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
});

describe('citations in Markdown', () => {
	it.each([
		['a numbered section as a link', '[roadmap §1](roadmap.md#1-goals)'],
		['a numbered section as emphasised link text', '[_roadmap §1_](roadmap.md#1-goals)'],
		[
			'a numbered section as a reference',
			source('[roadmap §1][]', '', '[roadmap §1]: roadmap.md'),
		],
		['a section by its heading, with its path as code', 'See `docs/guide.md`, "Running".'],
		['an ADR quoted in a code span', 'See `ADR 0003`.'],
		['an ADR quoted in a code span after an escaped backtick', 'See \\` and `ADR 0003`.'],
		['a list of ADRs over two lines of a blockquote', '> See ADRs 0001\n> and 0002.'],
		['an ADR with a character reference', 'See ADR 000&#50;.'],
		["a code span's `ADR` before a number", 'See `ADR` 0003.'],
		['a code span straight after an ADR', 'See ADR 0001`0003`.'],
		['a heading with escaped backticks', 'See docs/guide.md, "The \\`check\\` script".'],
	])('accepts %s', (_description, text) => {
		expect(messageIds(text, 'docs/page.md')).toEqual([]);
	});

	it.each([
		['a missing ADR as link text', '[ADR 0003](adr/0003-third.md)', ['missingAdr']],
		[
			'a missing heading, with its path as code',
			'See `docs/guide.md`, "Gone".',
			['missingHeading'],
		],
		['a missing ADR after an escaped backtick', 'See \\`ADR 0003 and `code`.', ['missingAdr']],
		[
			'a missing ADR in a list over two lines of a blockquote',
			'> See ADRs 0001\n> and 0003.',
			['missingAdr'],
		],
		['a missing ADR with a character reference', 'See ADR 000&#51;.', ['missingAdr']],
		[
			'an ADR number with a backslash, which escapes only punctuation',
			String.raw`See ADR 000\3.`,
			['adrDigits'],
		],
		[
			'a missing heading with an escape, in a link',
			String.raw`[docs/guide.md, "Gone\!"](guide.md)`,
			['missingHeading'],
		],
		[
			'a missing heading partly emphasised, in a link',
			'[docs/guide.md, "Gone _now_"](guide.md)',
			['missingHeading'],
		],
		['a missing ADR partly strong', 'See **ADR** 0003.', ['missingAdr']],
		[
			'a missing heading in a link, with its path as code',
			'[See `docs/guide.md`, "Gone"](guide.md)',
			['missingHeading'],
		],
		['a numbered section', 'See roadmap §1.', ['sectionAsLink']],
		['a numbered section with no doc', 'See §1.', ['sectionAsLink']],
		['a numbered section in alt text', '![roadmap §1](chart.png)', ['sectionByHeading']],
		[
			"a numbered section in a link's title",
			'[Roadmap](roadmap.md "roadmap §1")',
			['sectionByHeading'],
		],
		[
			"a numbered section in a definition's title",
			'[roadmap]: roadmap.md "roadmap §1"',
			['sectionByHeading'],
		],
		[
			"a numbered section in a linked image's alt text",
			'[![roadmap §1](chart.png)](roadmap.md#1-goals)',
			['sectionByHeading'],
		],
	])('rejects %s', (_description, text, expected) => {
		expect(messageIds(text, 'docs/page.md')).toEqual(expected);
	});

	it.each([
		['accepts a heading the text has but the saved file lacks', 'docs/guide.md', 'Run', []],
		[
			'rejects a heading the saved file has but the text lacks',
			'docs/guide.md',
			'Running',
			['missingHeading'],
		],
		["accepts a heading of a file that isn't saved at all", 'docs/page.md', 'Run', []],
		[
			"rejects a missing heading of a file that isn't saved at all",
			'docs/page.md',
			'Gone',
			['missingHeading'],
		],
	])('%s, cited in the file being linted', (_description, file, heading, expected) => {
		// The headings as they are being edited: the guide on disk has `Running`, not `Run`, and the
		// page isn't on disk.
		const text = source('# Guide', '', '## Run', '', `See ${file}, "${heading}".`);
		expect(messageIds(text, file)).toEqual(expected);
	});

	it('reports a missing ADR in a list over two lines of a blockquote at its number', () => {
		const text = '> See ADRs 0001\n> and 0003.';
		const messages = lintInFixture(text, 'docs/page.md', { citations: citations(fixtureRoot) });
		expect(messages).toMatchObject([{ line: 2, column: 7, endLine: 2, endColumn: 11 }]);
	});
});

describe('citations, as files change', () => {
	it('reads the cited file as it is when linting, so a renamed heading fails', () => {
		const root = mkdtempSync(path.join(tmpdir(), 'citations-'));
		onTestFinished(() => {
			rmSync(root, { recursive: true });
		});
		cpSync(fixtureRoot, root, { recursive: true });
		const comment = '// docs/guide.md, "Running"';
		expect(messageIds(comment, 'src/fixture.js', root)).toEqual([]);

		const guide = path.join(root, 'docs', 'guide.md');
		writeFileSync(guide, readFileSync(guide, 'utf8').replace('## Running', '## Run'));
		expect(messageIds(comment, 'src/fixture.js', root)).toEqual(['missingHeading']);
	});
});
