// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What the comparison shows of the API's scenarios and voting methods. The page is built with it, so a visitor's browser asks the API only for counts.

import type { CatalogueMethod } from '@polledanswer/api/src/catalogue.ts';
import type { StoredScenario } from '@polledanswer/api/src/scenario.ts';
import type { BallotGroup } from '@polledanswer/design-system/ballots.ts';

import type { components } from '../api-types.ts';

/** The rules of one count, as the API takes them. */
export type Rules = components['schemas']['Rules'];

/** A voting method to count with. */
export interface Method {
	/** Its name. */
	readonly name: string;
	/** Where its rules are written out. */
	readonly href: string;
	/** What the API needs, to count with it. */
	readonly rules: Rules;
}

/** Ballots to count, with everything that a count of them needs. */
export interface Countable {
	/** The options, by their names, in the poll's order. */
	readonly options: readonly string[];
	/** The same options, in the order that breaks ties. */
	readonly lotOrder: readonly string[];
	/** The ballots. */
	readonly ballots: readonly BallotGroup[];
	/** What to count them with, A to Z. */
	readonly methods: readonly Method[];
}

/** One of a scenario's ballot sets. */
export interface BallotSet extends Countable {
	/** Tells it from the scenario's others. */
	readonly id: string;
	/** What its ballots are. */
	readonly description: string;
}

/** A work that a scenario comes from. */
export interface Source {
	/** Tells it from the others. */
	readonly id: string;
	/** Its citation, without the address that the link has. */
	readonly citation: string;
	/** Where to read it, when it can be read on the web. */
	readonly url?: string;
	/** The part that says so, such as its pages. */
	readonly at?: string;
}

/** A scenario, as the page shows it. */
export interface PageScenario extends Pick<
	StoredScenario,
	'id' | 'name' | 'scene' | 'shows' | 'explanation' | 'dataset'
> {
	/** The works it comes from. */
	readonly sources: readonly Source[];
	/** Its ballot sets. */
	readonly ballotSets: readonly BallotSet[];
}

/** The voting methods that count a visitor's own ballots. */
export interface MyMethods {
	/** Those that count every choice. */
	readonly ranked: readonly Method[];
	/** Those that count only the first. */
	readonly firstChoices: readonly Method[];
}

/** The scenario that the page opens on. */
export const openingScenario = 'same-ballots-different-winners';

const names = new Intl.Collator('en-AU');

function byName(a: { readonly name: string }, b: { readonly name: string }): number {
	return names.compare(a.name, b.name);
}

function methodFor(catalogue: readonly CatalogueMethod[], rules: Rules): Method {
	const method = catalogue.find(({ id }) => id === rules.method);
	const version = method?.specVersions.find(
		({ specVersion }) => specVersion === rules.specVersion,
	);
	if (method === undefined || version === undefined) {
		throw new RangeError(
			`The catalogue has no ${rules.method} ${String(rules.specVersion)}, which the page counts with.`,
		);
	}
	return { name: method.name, href: version.url, rules };
}

/**
Puts the scenarios in the order that the page lists them, with what it shows of each.
@param stored - The scenarios, as the API's `scenarios.json` holds them.
@param catalogue - The voting methods, as its `catalogue.json` holds them.
@returns The scenario that the page opens on, then the rest from A to Z.
@throws A {@link RangeError} when that scenario is missing, or the catalogue lacks a voting method that one counts with.
@example
```ts
const opening = { id: openingScenario, name: 'Same ballots', shows: '', explanation: '', sources: [], ballotSets: [] };
const [{ name }] = pageScenarios([opening], []); // 'Same ballots'
```
*/
export function pageScenarios(
	stored: readonly StoredScenario[],
	catalogue: readonly CatalogueMethod[],
): [PageScenario, ...PageScenario[]] {
	const scenarios = stored.map(
		({ id, name, scene, shows, explanation, dataset, sources, ballotSets }) => {
			return {
				id,
				name,
				shows,
				explanation,
				...(scene !== undefined && { scene }),
				...(dataset !== undefined && { dataset }),
				sources: sources.map(({ id: source, citation, url, at }) => {
					return {
						id: source,
						citation: citation.replace(url ?? '', '').trim(),
						...(url !== undefined && { url }),
						...(at !== undefined && { at }),
					};
				}),
				ballotSets: ballotSets.map((each) => {
					return {
						id: each.id,
						description: each.description,
						options: each.options,
						lotOrder: each.lotOrder,
						// `pnpm check:methods` holds each ballot to its ballot type, and every scenario's is ranked or single choice.
						ballots: each.ballots as readonly BallotGroup[],
						methods: each.counts
							.map(({ rules }) => methodFor(catalogue, rules as Rules))
							.toSorted(byName),
					};
				}),
			};
		},
	);
	const opening = scenarios.find(({ id }) => id === openingScenario);
	if (opening === undefined) {
		throw new RangeError(`The page opens on ${openingScenario}, which isn't a scenario.`);
	}
	return [opening, ...scenarios.filter((scenario) => scenario !== opening).toSorted(byName)];
}

/**
Gives the voting methods that count a visitor's own ballots, each under its newest spec version.
@param catalogue - The voting methods, as the API's `catalogue.json` holds them.
@returns Those that count every choice, and those that count only the first.
@throws A {@link RangeError} when the catalogue has no such voting method.
@example
```ts
const url = 'https://example.com/';
const about = { family: { id: 'some', name: 'Some', url }, ballotType: { id: 'ranked', name: 'Ranked', url }, criteria: [], specVersions: [{ specVersion: 1, url, parameters: [] }] };
const catalogue = ['borda', 'copeland', 'instant-runoff', 'plurality', 'ranked-pairs', 'schulze'].map((id) => ({ id, name: id, elects: 'one' as const, ...about }));
const count = myMethods(catalogue).ranked.length; // 5
```
*/
export function myMethods(catalogue: readonly CatalogueMethod[]): MyMethods {
	const newest = (method: Rules['method'], parameters: Rules['parameters']): Method => {
		const versions = catalogue.find(({ id }) => id === method)?.specVersions ?? [];
		const specVersion = Math.max(0, ...versions.map((version) => version.specVersion));
		return methodFor(catalogue, { method, specVersion, parameters });
	};
	// A ballot can leave options out, but not rank two of them equally.
	const marked = { min: 1, max: 'all' } as const;
	const ranked = { marked, equalRankings: false };
	return {
		ranked: [
			newest('borda', ranked),
			newest('copeland', ranked),
			// It never lets a ballot rank options equally, so it doesn't take that parameter.
			newest('instant-runoff', { marked }),
			newest('ranked-pairs', ranked),
			newest('schulze', ranked),
		].toSorted(byName),
		firstChoices: [newest('plurality', {})],
	};
}
