// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// GET /v1/methods, through the API as buildApp builds it. testApp checks every response against openapi.json.

import { readdirSync } from 'node:fs';
import path from 'node:path';

import { countedSpecVersions } from '@polledanswer/engine';
import { describe, expect, it } from 'vitest';

import { headingsIn, parseMarkdown, type PageHeading } from '../../../scripts/lib/markdown.ts';
import { readText } from '../../../scripts/lib/workspace.ts';
import type { VotingMethod } from './catalogue.ts';
import type { Page } from './pagination.ts';
import { testApp, type TestApp } from './test-app.ts';

const root = path.resolve(import.meta.dirname, '../../..');

// Where GitHub shows the main branch's files, from the repository that package.json names.
const { repository } = JSON.parse(readText(path.join(root, 'package.json'))) as {
	readonly repository: { readonly url: string };
};
const main = `${repository.url.replace(/^git\+/v, '').replace(/\.git$/v, '')}/blob/main/`;

// The headings of each page that a link names a section of, by its file, so that each is parsed once.
const headingsByFile = new Map<string, PageHeading[]>();

// The heading that a link leads to in this checkout: its section's, or its page's title when it names no section. For a title, only the page's first line is parsed, so a page with anything above its title has none here. Parsing every spec version whole took the test of the links, below, past Vitest's 5 seconds on Windows.
function headingAt(url: string): string | undefined {
	expect(url.startsWith(main), `${url} isn't in ${main}`).toBe(true);
	const [file = '', id] = url.slice(main.length).split('#', 2);
	const page = readText(path.join(root, file));
	if (id === undefined) {
		const [firstLine = ''] = page.split(/\r?\n/v, 1);
		return headingsIn(parseMarkdown(firstLine, file))[0]?.text;
	}
	const headings = headingsByFile.getOrInsertComputed(file, () =>
		headingsIn(parseMarkdown(page, file)),
	);
	return headings.find((heading) => heading.id === id)?.text;
}

// A page of the list, as a client reads it.
async function page(api: TestApp, query = ''): Promise<Page<VotingMethod>> {
	const response = await api.inject({ method: 'GET', url: `/v1/methods${query}` });
	expect(response.statusCode).toBe(200);
	return response.json<Page<VotingMethod>>();
}

// A value for each parameter that the counted spec versions take, in the form its kind gives.
const values: Readonly<Record<string, unknown>> = {
	marked: { min: 1, max: 'all' },
	equalRankings: true,
	scale: { min: 0, max: 5 },
	seats: 1,
};

describe('GET /v1/methods', () => {
	it('lists every voting method in docs/methods/specs/, by identifier, on one page', async () => {
		await using api = await testApp();
		const specs = path.resolve(import.meta.dirname, '../../../docs/methods/specs');
		const { items, nextCursor } = await page(api);
		const ids = items.map(({ id }) => id);
		expect(new Set(ids)).toEqual(new Set(readdirSync(specs)));
		expect(ids.slice(1).every((id, index) => id > String(ids[index]))).toBe(true);
		expect(nextCursor).toBeNull();
	});

	it('gives a voting method in full', async () => {
		await using api = await testApp();
		const { items } = await page(api);
		const citation =
			'Tideman, N. (1995). The single transferable vote. Journal of Economic Perspectives, 9(1), 27–38. https://doi.org/10.1257/jep.9.1.27';
		expect(items.find(({ id }) => id === 'au-stv-senate')).toEqual({
			id: 'au-stv-senate',
			name: 'Australian Senate STV',
			family: {
				id: 'stv',
				name: 'Single transferable vote',
				url: `${main}docs/methods/families/stv.md`,
			},
			ballotType: {
				id: 'ranked',
				name: 'Ranked',
				url: `${main}docs/methods/ballot-types/1.md#ranked`,
			},
			elects: 'several',
			proportional: {
				value: true,
				sources: [
					expect.objectContaining({
						id: 'australian-electoral-commission-nd',
						at: 'p. 1',
					}),
					{ id: 'tideman-1995', citation, url: 'https://doi.org/10.1257/jep.9.1.27' },
				],
			},
			criteria: [
				{
					criterion: {
						id: 'droop-proportionality-criterion',
						name: 'Droop proportionality criterion',
						url: `${main}docs/methods/criteria.md#droop-proportionality-criterion`,
					},
					passes: false,
					sources: [
						expect.objectContaining({ id: 'janson-2018', at: 'p. 3' }),
						expect.objectContaining({ at: 'Subsection 273(8)' }),
					],
				},
			],
			specVersions: [
				{
					specVersion: 1,
					counted: true,
					url: `${main}docs/methods/specs/au-stv-senate/1.md`,
					parameters: [
						{ id: 'marked', name: 'Options marked', kind: 'count' },
						{ id: 'seats', name: 'Seats', kind: 'size' },
					],
					fixedParameters: { equalRankings: false },
				},
			],
		});
	});

	it('links each family, ballot type, voting criterion and spec version to the page or section that has its name', async () => {
		await using api = await testApp();
		const { items } = await page(api);
		const links = items.flatMap(({ name, family, ballotType, criteria, specVersions }) => {
			const versions = specVersions.map(({ specVersion, url }) => {
				const title = `${name}, spec version ${String(specVersion)}`;
				return { name: title, url };
			});
			const named = [family, ballotType, ...criteria.map(({ criterion }) => criterion)];
			return [...named.map((one) => ({ name: one.name, url: one.url })), ...versions];
		});
		// Each address is followed once, however many voting methods link to it.
		const urls = new Set(links.map(({ url }) => url));
		const headings = new Map(urls.values().map((url) => [url, headingAt(url)]));
		expect(links.map(({ url }) => ({ name: headings.get(url), url }))).toEqual(links);
	});

	it.each([1, 5, 20])('gives the same list, %i at a time', async (limit) => {
		await using api = await testApp();
		const listed: VotingMethod[] = [];
		let query = `?limit=${String(limit)}`;
		while (query !== '') {
			const { items, nextCursor } = await page(api, query);
			listed.push(...items);
			query = nextCursor === null ? '' : `?limit=${String(limit)}&cursor=${nextCursor}`;
		}
		const { items: whole } = await page(api);
		expect(listed).toEqual(whole);
	});

	it('says that each spec version the engine counts is counted, and no other', async () => {
		await using api = await testApp();
		const { items } = await page(api);
		const counted = items.flatMap(({ id: method, ballotType, specVersions }) => {
			return specVersions
				.filter((listed) => listed.counted)
				.map(({ specVersion }) => ({ method, specVersion, ballotType: ballotType.id }));
		});
		expect(new Set(counted)).toEqual(new Set(countedSpecVersions));
	});

	it.each(countedSpecVersions)(
		"lists the parameters the sandbox takes for $method's spec version $specVersion, and no others",
		async ({ method, specVersion }) => {
			await using api = await testApp();
			const { items } = await page(api);
			const listed = items
				.find(({ id }) => id === method)
				?.specVersions.find((one) => one.specVersion === specVersion);
			const ids = listed?.parameters.map(({ id }) => id) ?? [];
			// The sandbox's answer when it's sent these parameters.
			const status = async (parameters: readonly string[]): Promise<number> => {
				const { statusCode } = await api.inject({
					method: 'POST',
					url: '/v1/tally',
					payload: {
						rules: {
							method,
							specVersion,
							parameters: Object.fromEntries(
								parameters.map((id) => [id, values[id]]),
							),
						},
						options: ['alice', 'bob'],
						ballots: [],
					},
				});
				return statusCode;
			};
			await expect(status(ids)).resolves.toBe(200);
			for (const left of ids) {
				const others = ids.filter((id) => id !== left);
				await expect(status(others), `without ${left}`).resolves.toBe(400);
			}
			const extras = Object.keys(values).filter((id) => !ids.includes(id));
			for (const extra of extras) {
				await expect(status([...ids, extra]), `with ${extra}`).resolves.toBe(400);
			}
		},
	);

	it.each([
		['/v1/methods?limit=0', '/querystring/limit', 'must be >= 1'],
		['/v1/methods?limit=101', '/querystring/limit', 'must be <= 100'],
		['/v1/methods?limit=ten', '/querystring/limit', 'must be integer'],
		['/v1/methods?page=2', '/querystring/page', 'must NOT have additional properties'],
		['/v1/methods?a%2Fb=1', '/querystring/a~1b', 'must NOT have additional properties'],
		['/v1/methods?a~b=1', '/querystring/a~0b', 'must NOT have additional properties'],
	])('rejects %s, naming what failed', async (url, failedPath, message) => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: {
				code: 'invalid_request',
				message: 'The request does not match its schema.',
				details: [{ path: failedPath, message }],
			},
		});
	});

	it('names only the first failure', async () => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url: '/v1/methods?limit=0&page=2' });
		expect(response.statusCode).toBe(400);
		expect(response.json<{ error: { details: unknown[] } }>().error.details).toHaveLength(1);
	});

	it('rejects a cursor that it never gives', async () => {
		await using api = await testApp();
		const response = await api.inject({ method: 'GET', url: '/v1/methods?cursor=abc' });
		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({
			error: { code: 'invalid_request', message: 'No such cursor.' },
		});
	});
});
