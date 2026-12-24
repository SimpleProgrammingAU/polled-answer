// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The requests the repository's README shows a caller, each sent to the API as curl would send it, so that the README stays true. A request is a `curl` command in an `sh` block, and the `json` block after it, if there's one before the next request or heading, is the response shown for it. Any other code block with a `curl` or JSON fails, so none goes unchecked. testApp checks every response against openapi.json.

import path from 'node:path';

import type { InjectOptions } from 'fastify';
import { describe, expect, it } from 'vitest';

import { parseMarkdown } from '../../../scripts/lib/markdown.ts';
import { readText } from '../../../scripts/lib/workspace.ts';
import { testApp } from './test-app.ts';

// Where the README's requests go.
const origin = 'https://api.polledanswer.com';

// A request the README shows.
interface ShownRequest {
	// Its method and path, such as `GET /v1/methods`.
	readonly name: string;
	// The request, as `inject` takes it.
	readonly request: InjectOptions;
	// The response shown for it, as JSON, if there's one.
	response?: string;
}

// The next word of a shell command, after spaces or a line's `\`: in single quotes, or with nothing in it that the shell would read as more than itself.
const nextWord = /(?:[ \t]|\\\r?\n)*(?:'(?<quoted>[^']*)'|(?<plain>[\w.:\/=@%+,\-]+))(?=\s|$)/gvy;

// A command's words, as the shell would split it.
function wordsOf(command: string): string[] {
	const found = command.matchAll(nextWord).toArray();
	const rest = command.slice(found.map(([text]) => text).join('').length);
	if (rest.trim() !== '') {
		throw new Error(`README.md has a \`curl\` this spec can't read, from: ${rest.trim()}`);
	}
	return found.map(({ groups }) => groups?.quoted ?? groups?.plain ?? '');
}

// The request a `curl` command sends. It reads only what the README uses, and refuses the rest, so that no request is checked as something it isn't.
function requestOf(command: string): ShownRequest {
	const [, address = '', ...options] = wordsOf(command);
	if (!address.startsWith(`${origin}/`)) {
		throw new Error(`README.md's \`curl\` calls ${address}, not a route at ${origin}.`);
	}
	const url = address.slice(origin.length);
	const headers: Record<string, string> = {};
	let payload: string | undefined;
	for (let at = 0; at < options.length; at += 2) {
		const [option = '', value = ''] = options.slice(at, at + 2);
		const header = /^(?<name>[^:]+): (?<value>.+)$/v.exec(value)?.groups;
		if (option === '--header' && header !== undefined) {
			headers[String(header.name).toLowerCase()] = String(header.value);
		} else if (option === '--data' && payload === undefined) {
			payload = value;
		} else {
			throw new Error(
				`README.md's \`curl\` has \`${options.slice(at, at + 2).join(' ')}\`, which this spec can't read. Teach it to, or leave that out.`,
			);
		}
	}
	if (payload === undefined) {
		return { name: `GET ${url}`, request: { method: 'GET', url, headers } };
	}
	return {
		name: `POST ${url}`,
		request: {
			method: 'POST',
			url,
			// The Content-Type curl gives `--data` when no header does.
			headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
			payload,
		},
	};
}

// A part of a page, such as a heading, a list or a code block.
type Part = ReturnType<typeof parseMarkdown>['children'][number];

// A page's code block.
type CodeBlock = Extract<Part, { type: 'code' }>;

// Every code block in a part of a page, such as those in a list's items.
function codeBlocksIn(part: Part): CodeBlock[] {
	if (part.type === 'code') {
		return [part];
	}
	return 'children' in part ? part.children.flatMap((child) => codeBlocksIn(child)) : [];
}

// Whether a code block has something to check, whatever language it's marked as.
function hasCurlOrJson({ lang, value }: CodeBlock): boolean {
	return lang?.startsWith('json') === true || /\bcurl\b|^\s*[\[\{]/v.test(value);
}

// The requests a page shows, each with the response shown for it, and every other code block that has a `curl` or JSON, which nothing here would check.
function shownIn(markdown: string): {
	readonly requests: readonly ShownRequest[];
	readonly unread: readonly string[];
} {
	const parts = parseMarkdown(markdown, 'README.md').children;
	const requests: ShownRequest[] = [];
	const read = new Set<Part>();
	let awaiting: ShownRequest | undefined;
	for (const part of parts) {
		if (part.type === 'heading') {
			awaiting = undefined;
		} else if (part.type === 'code' && part.lang === 'sh' && part.value.startsWith('curl ')) {
			awaiting = requestOf(part.value);
			requests.push(awaiting);
			read.add(part);
		} else if (awaiting !== undefined && part.type === 'code' && part.lang === 'json') {
			awaiting.response = part.value;
			awaiting = undefined;
			read.add(part);
		}
	}
	const unread = parts
		.flatMap((part) => codeBlocksIn(part))
		.filter((block) => !read.has(block) && hasCurlOrJson(block));
	return { requests, unread: unread.map(({ value }) => value) };
}

// JSON a line at a time, with its keys in their own order, so that two that differ show where.
function laidOut(json: string): string {
	return JSON.stringify(JSON.parse(json), undefined, '\t');
}

describe("README.md's requests", () => {
	const readme = readText(path.resolve(import.meta.dirname, '../../../README.md'));
	const { requests, unread } = shownIn(readme);
	const withResponse = requests.filter(({ response }) => response !== undefined);

	it('and their responses are every code block with a curl or JSON', () => {
		expect(
			unread,
			'README.md has a code block that this spec would leave unchecked. Start an `sh` block with a `curl`, and give its response in the next `json` block, under the same heading, with neither in a list or a quote.',
		).toStrictEqual([]);
	});

	it('show the response to POST /v1/tally', () => {
		expect(withResponse.map(({ name }) => name)).toContain('POST /v1/tally');
	});

	it.each(requests)('succeed: $name', async ({ request }) => {
		await using api = await testApp();
		const { statusCode, body } = await api.inject(request);
		expect(statusCode, body).toBe(200);
	});

	it.each(withResponse)(
		'get the response shown: $name',
		async ({ name, request, response = '' }) => {
			await using api = await testApp();
			const { body } = await api.inject(request);
			expect(
				laidOut(response),
				`README.md shows a response to ${name} that the API doesn't give. Put the API's in its place, which \`pnpm format\` lays out, and check that the paragraph above it still describes it.`,
			).toBe(laidOut(body));
		},
	);
});
