// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable local/citations -- This spec's strings cite the fixture repository in eslint/fixtures/repository, not this one. */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { fixtureRoot, lintInFixture, source } from './fixture-repo.ts';
import { markdownLinks } from './markdown-links.ts';

// Lints Markdown as though it were `file` in the repository at `root`. The file needn't exist.
function messageIds(
	text: string,
	file = 'docs/page.md',
	root = fixtureRoot,
): (string | undefined)[] {
	const rules = { 'markdown-links': markdownLinks(root) };
	return lintInFixture(text, file, rules, root).map((message) => message.messageId);
}

// Copies the fixture repository, for a test to change, to a temporary folder whose name starts with
// `prefix`. It's removed when the test finishes.
function fixtureCopy(prefix = 'markdown-links-'): string {
	const root = mkdtempSync(path.join(tmpdir(), prefix));
	onTestFinished(() => {
		rmSync(root, { recursive: true });
	});
	cpSync(fixtureRoot, root, { recursive: true });
	return root;
}

// What the rule says of a heading that gives itself the id `id`, which GitHub gives the id `github`,
// and whose words give `own`.
function customIdMessage(id: string, github: string, own: string): string {
	return `The heading gives itself the id \`${id}\` with \`{#…}\`, which GitHub doesn't honour: it shows \`{#${id}}\` as text and gives the heading the id \`${github}\`. Remove \`{#${id}}\`, and link to the heading by the id its words give, \`${own}\`.`;
}

describe('markdown-links', () => {
	it.each([
		['a file', '[Guide](guide.md)'],
		['a directory', '[ADRs](adr/)'],
		["a file that isn't Markdown, whose fragment it doesn't check", '[Data](../data.json#a)'],
		['a file from the repository root', '[Guide](/docs/guide.md)'],
		['a heading', '[Running](guide.md#running)'],
		['a repeated heading, by its second id', '[Notes](guide.md#notes-1)'],
		['a heading with code in it', '[Check](guide.md#the-check-script)'],
		[
			'a heading that gives itself an id, by the id GitHub gives it',
			'[Short](guide.md#short-name-short)',
		],
		['the top of a file', '[Guide](guide.md#top)'],
		['a percent-encoded path, with a query', '[Guide](guide%2Emd?plain=1#running)'],
		['an image', '![Data](../data.json)'],
		['a definition', source('[the guide][guide]', '', '[guide]: guide.md#running')],
		['a link to an ADR that cites it', '[ADR 0001](adr/0001-first-decision.md)'],
		['a link to a section that cites it', '[roadmap §2](roadmap.md#2-phases)'],
		['a link to the threat model', '[threat model §1](threat-model.md#1-scope)'],
		[
			'a reference that cites what it leads to',
			source('[ADR 0002][]', '', '[ADR 0002]: adr/0002-second-decision.md'),
		],
		['a citation with more words than it', '[see ADR 0002](adr/0002-second-decision.md)'],
		['a section citation with more words than it', '[see roadmap §2](roadmap.md#2-phases)'],
		['a section citation split by emphasis', '[roadmap _§1_](roadmap.md#1-goals)'],
		['a heading it cites', '[See docs/guide.md, "Running"](guide.md#running)'],
		[
			'a heading it cites, with its path as code',
			'[`docs/guide.md`, "Running"](guide.md#running)',
		],
		[
			'a repeated heading it cites, by its second id',
			'[docs/guide.md, "Notes"](guide.md#notes-1)',
		],
		[
			'a heading with code that it cites',
			'[docs/guide.md, "The `check` script"](guide.md#the-check-script)',
		],
		[
			'a heading with code that it cites without its backticks',
			'[docs/guide.md, "The check script"](guide.md#the-check-script)',
		],
		[
			'anywhere, for a heading that is missing, which citations reports',
			'[docs/guide.md, "Gone"](roadmap.md)',
		],
		[
			'anywhere, for a missing file, which citations reports',
			'[docs/gone.md, "Running"](roadmap.md)',
		],
		['an image as its text', '[![Guide](guide.md)](adr/0001-first-decision.md)'],
		['another ADR than it quotes', '[`ADR 0002`](adr/0001-first-decision.md)'],
		['another section than it quotes', '[`roadmap §1`](roadmap.md#2-phases)'],
		[
			'another ADR than it quotes after an escaped backtick',
			'[\\` and `ADR 0002`](adr/0001-first-decision.md)',
		],
		[
			'another ADR than it quotes right after an escaped backtick',
			'[a\\``ADR 0002`](adr/0001-first-decision.md)',
		],
		['a section whose doc is named as code', '[`roadmap` §2](roadmap.md#2-phases)'],
		['a section whose doc is capitalised', '[Roadmap §2](roadmap.md#2-phases)'],
		['a section whose doc is possessive', "[the roadmap's §2](roadmap.md#2-phases)"],
		[
			'a section whose doc is possessive, with a curly apostrophe',
			'[the roadmap’s §2](roadmap.md#2-phases)',
		],
		['a section whose citation wraps a line', '[see the roadmap\n§2](roadmap.md#2-phases)'],
		['a section whose doc wraps a line', '[see threat\nmodel §1](threat-model.md#1-scope)'],
		[
			'a section of a page outside the repository',
			'[RFC 9110 §15](https://example.invalid/rfc9110#section-15)',
		],
		[
			'two sections of a page outside the repository',
			'[RFC 9110 §15 and §16](https://example.invalid/rfc9110)',
		],
		[
			'a reference to a section of a page outside the repository',
			source('[RFC 9110 §15][rfc]', '', '[rfc]: https://example.invalid/rfc9110#section-15'),
		],
		[
			'another section than code that starts with a backtick quotes',
			'[See `` `roadmap §1 ``](roadmap.md#2-phases)',
		],
		[
			'another section than code that ends with a backtick quotes',
			'[See `` roadmap §1` ``](roadmap.md#2-phases)',
		],
		[
			'another section than code with a backtick in it quotes',
			'[See `` a`b roadmap §1 ``](roadmap.md#2-phases)',
		],
	])('accepts a link to %s', (_description, text) => {
		expect(messageIds(text)).toEqual([]);
	});

	it.each([
		['an https URL', '[Example](https://example.invalid/missing.md#gone)'],
		['a mailto URL', '[Mail](mailto:nobody@example.invalid)'],
		['a protocol-relative URL', '[Example](//example.invalid/missing.md)'],
	])("doesn't fetch %s", (_description, text) => {
		expect(messageIds(text)).toEqual([]);
	});

	it('leaves an empty link alone, and one to no heading in its file', () => {
		expect(messageIds(source('[Nothing]()', '', '[Here](#)'))).toEqual([]);
	});

	it.each([
		['accepts', '[Below](#running)', []],
		['accepts a repeated heading, by its second id, in', '[Notes](#notes-1)', []],
		['accepts the top of', '[Top](#top)', []],
		['accepts a definition of', source('[below][]', '', '[below]: #running'), []],
		['reads unsaved headings for', '[Below](#run)', []],
		['reads unsaved headings for a link that names', '[Below](guide.md#run)', []],
		['rejects a missing heading in', '[Gone](#gone)', ['missingHeading']],
		['rejects a heading in the wrong case in', '[Running](#Running)', ['missingHeading']],
		[
			'rejects a definition of a missing heading in',
			source('[gone][]', '', '[gone]: #gone'),
			['missingHeading'],
		],
	])('%s a link within its file', (_description, link, expected) => {
		// The headings as they are being edited: the guide on disk has no `Run`.
		const text = source(
			'# Guide',
			'',
			'## Running',
			'',
			'### Notes',
			'',
			'## Run',
			'',
			'### Notes',
		);
		expect(messageIds(source(text, link), 'docs/guide.md')).toEqual(expected);
	});

	it('rejects a link within its file to the id a heading gives itself, as well as the heading', () => {
		const text = source('# Guide', '', '## Short name {#short}', '', '[Short](#short)');
		expect(messageIds(text, 'docs/guide.md')).toEqual(['customId', 'missingHeading']);
	});

	it('rejects a heading that gives itself an id, naming the id GitHub gives it and the one its words give', () => {
		const text = source(
			'# Guide',
			'',
			'## Zwicker (2016) {#zwicker-2016}',
			'',
			'## Notes',
			'',
			'## Notes {#mine}',
			'',
			'## Notes {#mine}',
		);
		const rules = { 'markdown-links': markdownLinks(fixtureRoot) };
		expect(lintInFixture(text, 'docs/guide.md', rules)).toMatchObject([
			{
				line: 3,
				message: customIdMessage(
					'zwicker-2016',
					'zwicker-2016-zwicker-2016',
					'zwicker-2016',
				),
			},
			{ line: 7, message: customIdMessage('mine', 'notes-mine', 'notes-1') },
			{ line: 9, message: customIdMessage('mine', 'notes-mine-1', 'notes-2') },
		]);
	});

	it('tells a heading with no words but the id it gives itself to have some', () => {
		const rules = { 'markdown-links': markdownLinks(fixtureRoot) };
		expect(
			lintInFixture(source('# Guide', '', '## {#only}'), 'docs/guide.md', rules),
		).toMatchObject([
			{
				line: 3,
				message:
					"The heading gives itself the id `only` with `{#…}`, which GitHub doesn't honour: it shows `{#only}` as text and gives the heading the id `only`. Give the heading words in place of `{#only}`, and link to it by the id they give.",
			},
		]);
	});

	it('rejects a heading whose brace is escaped, since only a code span quotes the form', () => {
		expect(
			messageIds(source('# Guide', '', String.raw`## Title \{#id}`), 'docs/guide.md'),
		).toEqual(['customId']);
	});

	it.each([
		['quotes it in a code span', '## Why not `{#id}`'],
		['has it before its end', '## A {#a} heading'],
	])('accepts a heading that %s', (_description, heading) => {
		expect(messageIds(source('# Guide', '', heading), 'docs/guide.md')).toEqual([]);
	});

	it('reads a link up a directory from where the file is', () => {
		expect(messageIds('[Guide](../guide.md#running)', 'docs/sub/page.md')).toEqual([]);
	});

	it.each([
		['a missing file', '[Gone](gone.md)', 'missingFile'],
		['a malformed escape', '[Gone](gone%E0%A4%A.md)', 'missingFile'],
		// An encoded `/` is part of a name, not a separator, so this names `adr%2F0001-first-decision.md`.
		['an encoded slash', '[ADR](adr%2F0001-first-decision.md)', 'missingFile'],
		['an encoded backslash', '[ADR](adr%5C0001-first-decision.md)', 'missingFile'],
		['an image of a missing file', '![Gone](gone.png)', 'missingFile'],
		[
			'a definition of a missing file',
			source('[gone][]', '', '[gone]: gone.md'),
			'missingFile',
		],
		['a file outside the repository', '[Out](../../outside.md)', 'outside'],
		["the repository's parent", '[Up](../..)', 'outside'],
		['a file above the root', '[Out](/../outside.md)', 'outside'],
		// A URL reads `\` as `/`, so this is `file://host/share.md`, which only Windows reads as a file.
		['a file on another host', String.raw`[Share](\\\\host\\share.md)`, 'outside'],
		// The host is empty, so this is `file:///top.md`, which names no drive on Windows.
		['a file at the top of the file system', String.raw`[Top](\\\\/top.md)`, 'outside'],
		['a missing heading', '[Gone](guide.md#gone)', 'missingHeading'],
		['a heading in the wrong case', '[Running](guide.md#Running)', 'missingHeading'],
		['a malformed fragment', '[Gone](guide.md#%E0%A4%A)', 'missingHeading'],
		[
			"the id a heading gives itself, which GitHub doesn't honour",
			'[Short](guide.md#short)',
			'missingHeading',
		],
		[
			'front matter, which is not a heading',
			'[Status](adr/0001-first-decision.md#status-accepted)',
			'missingHeading',
		],
		['another ADR than it cites', '[ADR 0002](adr/0001-first-decision.md)', 'adr'],
		['an ADR outside docs/adr', '[ADR 0001](guide.md)', 'adr'],
		['an ADR elsewhere', '[ADR 0001](https://example.invalid/0001)', 'adr'],
		['an ADR in HTML', '[<b>ADR 0002</b>](adr/0001-first-decision.md)', 'adr'],
		['another section than it cites', '[roadmap §1](roadmap.md#2-phases)', 'section'],
		['another doc than it cites', '[roadmap §1](guide.md#running)', 'section'],
		['a section elsewhere', '[roadmap §1](https://example.invalid/roadmap)', 'section'],
		[
			'another section than a capitalised citation',
			'[Roadmap §1](roadmap.md#2-phases)',
			'section',
		],
		['another ADR than its text cites', '[see ADR 0002](adr/0001-first-decision.md)', 'adr'],
		['two ADRs', '[ADRs 0001 and 0002](adr/0001-first-decision.md)', 'oneCitation'],
		[
			'one ADR twice',
			'[ADR 0001, that is ADR 0001](adr/0001-first-decision.md)',
			'oneCitation',
		],
		['a section and an ADR', '[roadmap §1, after ADR 0001](roadmap.md#1-goals)', 'oneCitation'],
		['another section than its text cites', '[see roadmap §2](roadmap.md#1-goals)', 'section'],
		[
			'another file than the heading it cites',
			'[docs/guide.md, "Running"](roadmap.md)',
			'heading',
		],
		['another heading than it cites', '[docs/guide.md, "Running"](guide.md#notes)', 'heading'],
		['the file of the heading it cites', '[docs/guide.md, "Running"](guide.md)', 'heading'],
		[
			'the heading it cites, elsewhere',
			'[docs/guide.md, "Running"](https://example.invalid/guide)',
			'heading',
		],
		[
			'an ADR and a heading',
			'[ADR 0001, and docs/guide.md, "Running"](adr/0001-first-decision.md)',
			'oneCitation',
		],
		['another doc than its text cites', '[see roadmap §1](guide.md#running)', 'section'],
		['a section the doc lacks', '[see roadmap §9](roadmap.md#1-goals)', 'missingSection'],
		['two sections', '[roadmap §1 and roadmap §9](roadmap.md#1-goals)', 'oneCitation'],
		['one section twice', '[roadmap §1, or roadmap §1](roadmap.md#1-goals)', 'oneCitation'],
		[
			'a reference to another section than its text cites',
			source('[see roadmap §1][first]', '', '[first]: guide.md'),
			'section',
		],
		[
			'a reference to another ADR',
			source('[ADR 0002][first]', '', '[first]: adr/0001-first-decision.md'),
			'adr',
		],
	])('rejects a link to %s', (_description, text, messageId) => {
		expect(messageIds(text)).toEqual([messageId]);
	});

	it('rejects a link to a section the doc lacks, and to its missing heading', () => {
		expect(messageIds('[roadmap §9](roadmap.md#9-later)')).toEqual([
			'missingHeading',
			'missingSection',
		]);
	});

	it.each([
		['accepts', '[§1](#1-goals)', []],
		['accepts more words around', '[see §1](#1-goals)', []],
		['rejects two sections for', '[§1 and §2](#1-goals)', ['oneCitation']],
		['rejects another heading than', '[§1](#2-phases)', ['section']],
		[
			'rejects a section the doc lacks, and its missing heading, for',
			'[§3](#3-later)',
			['missingHeading', 'missingSection'],
		],
	])('%s a section of the same doc', (_description, link, expected) => {
		const text = source('# Roadmap', '', '## 1. Goals', '', '## 2. Phases', '', link);
		expect(messageIds(text, 'docs/roadmap.md')).toEqual(expected);
	});

	it.each([
		['accepts', '[docs/guide.md, "Running"](#running)', []],
		['rejects another heading than', '[docs/guide.md, "Running"](#notes)', ['heading']],
		['reads unsaved headings for', '[docs/guide.md, "Run"](#running)', ['heading']],
		['accepts a citation in', '[docs/guide.md, "Notes on ADR 0002"](#notes-on-adr-0002)', []],
		[
			'rejects another heading than one with a citation in',
			'[docs/guide.md, "Notes on ADR 0002"](#running)',
			['heading'],
		],
	])('%s the heading a link within its file cites', (_description, link, expected) => {
		// The headings as they are being edited: the guide on disk has `Running`, not `Run`.
		const text = source(
			'# Guide',
			'',
			'## Running',
			'',
			'### Notes',
			'',
			'## Run',
			'',
			'## Notes on ADR 0002',
			'',
			link,
		);
		expect(messageIds(text, 'docs/guide.md')).toEqual(expected);
	});

	it.each([
		['a malformed escape', '[Gone](gone%E0%A4%A.md)'],
		['an encoded slash', '[ADR](adr%2F0001-first-decision.md)'],
	])(
		'rejects a link with %s as a missing file when the repository’s path has a space',
		(_description, text) => {
			// Its URL encodes the space as `%20`, which is the folder's, not the link's, so it's decoded.
			const root = fixtureCopy('markdown links ');
			expect(messageIds(text, 'docs/page.md', root)).toEqual(['missingFile']);
		},
	);

	it('rejects a link to a section of a doc that is missing', () => {
		const root = fixtureCopy();
		rmSync(path.join(root, 'docs', 'threat-model.md'));
		expect(
			messageIds('[threat model §1](threat-model.md#1-scope)', 'docs/page.md', root),
		).toEqual(['missingFile', 'missingSection']);
	});

	it('reads the target as it is when linting, so a renamed heading fails', () => {
		const root = fixtureCopy();
		const link = '[Running](guide.md#running)';
		expect(messageIds(link, 'docs/page.md', root)).toEqual([]);

		const guide = path.join(root, 'docs', 'guide.md');
		writeFileSync(guide, readFileSync(guide, 'utf8').replace('## Running', '## Run'));
		expect(messageIds(link, 'docs/page.md', root)).toEqual(['missingHeading']);
	});
});
