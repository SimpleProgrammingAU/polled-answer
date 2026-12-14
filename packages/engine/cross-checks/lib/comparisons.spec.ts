// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each cross-check against pref_voting compares, offline: the engine's counts of small polls against results made by hand, with each rule difference that docs/methods/cross-checks.md writes down, and each kind of difference reported.

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';
import { describe, expect, it } from 'vitest';

import { eventsOf } from '../../golden/lib/counts.ts';
import { count, type Count, type CountInput, type Rules } from '../../src/count.ts';
import { prefVotingComparisons, tiedForFirst } from './comparisons.ts';
import type { PrefVotingResult } from './pref-voting.ts';

const marked = { min: 1, max: 'all' } as const;
const ranked = { marked, equalRankings: false };

function counted<R extends Rules>(
	rules: R,
	options: readonly OptionIdentifier[],
	ballots: CountInput<R>['ballots'],
	lotOrder: readonly OptionIdentifier[] = options,
): Count {
	return count({ rules, options, ballots, lotOrder });
}

// pref_voting's totals, as the engine's count gives them.
function totalsOf(engine: Count): Map<OptionIdentifier, string> {
	const [computed] = eventsOf(engine, 'TotalsComputed');
	return new Map(Object.entries(computed?.totals ?? {}));
}

// pref_voting's head-to-head counts, as the engine's count gives them.
function headToHeadOf(engine: Count): Map<OptionIdentifier, Map<OptionIdentifier, string>> {
	const [computed] = eventsOf(engine, 'HeadToHeadCountsComputed');
	const rows = Object.entries(computed?.headToHeadCounts ?? {});
	return new Map(rows.map(([over, row]) => [over, new Map(Object.entries(row))]));
}

const plurality = { method: 'plurality', specVersion: 1, parameters: {} } as const;

describe('tiedForFirst', () => {
	it('gives the options of a tie for first, in the order the lot order put them', () => {
		const engine = counted(
			plurality,
			['alice', 'bob', 'carol'],
			['bob', 'alice'],
			['bob', 'carol', 'alice'],
		);
		expect(tiedForFirst(engine)).toStrictEqual(['bob', 'alice']);
	});

	it('gives the option elected when there is no tie', () => {
		expect(tiedForFirst(counted(plurality, ['alice', 'bob'], ['bob']))).toStrictEqual(['bob']);
	});
});

describe('the totals and the options tied for first', () => {
	const compare = prefVotingComparisons['plurality/1'];
	const engine = counted(plurality, ['alice', 'bob', 'carol'], ['bob', 'alice', 'bob']);

	it('find no difference when pref_voting gives the same', () => {
		expect(compare(engine, { winners: ['bob'], totals: totalsOf(engine) })).toStrictEqual({
			check: 'full',
			differences: [],
		});
	});

	it('report a total that differs, or an option the engine gives no total', () => {
		const totals = new Map([...totalsOf(engine), ['carol', '1'], ['dave', '0']]);
		expect(compare(engine, { winners: ['bob'], totals }).differences).toStrictEqual([
			"carol's total: the engine gives 0, pref_voting 1.",
			"dave's total: the engine gives undefined, pref_voting 0.",
		]);
	});

	it('report totals that one of them leaves out, and options tied for first that differ', () => {
		const schulze = counted(
			{ method: 'schulze', specVersion: 1, parameters: ranked },
			['alice'],
			[],
		);
		expect(compare(engine, { winners: ['alice'] }).differences).toStrictEqual([
			'The engine and pref_voting each give every option a total, but one of them gives none.',
			'the options tied for first: the engine gives ["bob"], pref_voting ["alice"].',
		]);
		expect(
			compare(schulze, { winners: ['alice'], totals: new Map() }).differences,
		).toStrictEqual([
			'The engine and pref_voting each give every option a total, but one of them gives none.',
		]);
	});

	it('report winners pref_voting leaves out', () => {
		expect(
			compare(engine, { winners: undefined, totals: totalsOf(engine) }).differences,
		).toStrictEqual(['the options tied for first: the engine gives ["bob"], pref_voting [].']);
	});
});

describe('instant-runoff', () => {
	const compare = prefVotingComparisons['instant-runoff/1'];
	const rules = { method: 'instant-runoff', specVersion: 1, parameters: { marked } } as const;
	const options = ['alice', 'bob', 'carol', 'dave'];

	it("compares the option elected with pref_voting's when no earlier round broke a tie for last", () => {
		const engine = counted(rules, options, [['alice'], ['bob'], ['carol', 'bob']]);
		expect(compare(engine, { winners: ['bob'] })).toStrictEqual({
			check: 'full',
			differences: [],
		});
		expect(compare(engine, { winners: ['alice'] }).differences).toStrictEqual([
			'the option elected: the engine gives ["bob"], pref_voting ["alice"].',
		]);
	});

	it('checks only that the option elected is one pref_voting could elect, when an earlier round broke a tie for last', () => {
		// Round 2 ties bob and carol on 3, and round 1 breaks it, where carol had 2 to bob's 3.
		const ballots = [
			...Array.from({ length: 4 }, () => ['alice']),
			...Array.from({ length: 3 }, () => ['bob']),
			...Array.from({ length: 2 }, () => ['carol']),
			['dave', 'carol'],
		];
		const engine = counted(rules, options, ballots);
		expect(engine.result.elected).toStrictEqual(['alice']);
		expect(compare(engine, { winners: ['bob'], everyWinner: ['alice', 'bob'] })).toStrictEqual({
			check: 'weaker',
			differences: [],
		});
		expect(
			compare(engine, { winners: ['bob'], everyWinner: ['bob'] }).differences,
		).toStrictEqual(['The engine elects alice, which isn\'t one of pref_voting\'s ["bob"].']);
		expect(compare(engine, { winners: ['bob'] }).differences).toStrictEqual([
			"The engine elects alice, which isn't one of pref_voting's [].",
		]);
	});
});

describe('Schulze', () => {
	const compare = prefVotingComparisons['schulze/1'];
	const engine = counted(
		{ method: 'schulze', specVersion: 1, parameters: ranked },
		['alice', 'bob'],
		[['alice'], ['alice', 'bob'], ['bob']],
	);

	it('compares the head-to-head counts and the potential winners', () => {
		expect(
			compare(engine, { winners: ['alice'], headToHead: headToHeadOf(engine) }),
		).toStrictEqual({
			check: 'full',
			differences: [],
		});
	});

	it('reports a head-to-head count that differs, or that the engine leaves out', () => {
		const headToHead = headToHeadOf(engine);
		headToHead.get('alice')?.set('bob', '9');
		headToHead.set(
			'carol',
			new Map([
				['alice', '0'],
				['carol', '0'],
			]),
		);
		expect(compare(engine, { winners: ['bob'], headToHead }).differences).toStrictEqual([
			"alice's head-to-head count over bob: the engine gives 2, pref_voting 9.",
			"carol's head-to-head count over alice: the engine gives undefined, pref_voting 0.",
			'the potential winners: the engine gives ["alice"], pref_voting ["bob"].',
		]);
	});

	it('reports head-to-head counts that one of them leaves out', () => {
		expect(compare(engine, { winners: ['alice'] }).differences).toStrictEqual([
			'The engine and pref_voting each give every head-to-head count, but one of them gives none.',
		]);
	});
});

describe('Ranked Pairs', () => {
	const compare = prefVotingComparisons['ranked-pairs/1'];
	const rules = { method: 'ranked-pairs', specVersion: 1, parameters: ranked } as const;
	const options = ['alice', 'bob', 'carol'];

	it("compares the options tied for first with pref_voting's when no equally strong defeats were ordered", () => {
		const engine = counted(rules, options, [['alice', 'bob', 'carol']]);
		const headToHead = headToHeadOf(engine);
		expect(compare(engine, { winners: ['alice'], headToHead })).toStrictEqual({
			check: 'full',
			differences: [],
		});
		expect(compare(engine, { winners: ['bob'], headToHead }).differences).toStrictEqual([
			'the options tied for first: the engine gives ["alice"], pref_voting ["bob"].',
		]);
	});

	it('checks only that the option elected is one pref_voting could elect, when equally strong defeats were ordered', () => {
		const cycle = [
			['alice', 'bob', 'carol'],
			['bob', 'carol', 'alice'],
			['carol', 'alice', 'bob'],
		];
		const engine = counted(rules, options, cycle);
		const headToHead = headToHeadOf(engine);
		expect(compare(engine, { winners: options, headToHead })).toStrictEqual({
			check: 'weaker',
			differences: [],
		});
		expect(compare(engine, { winners: [], headToHead }).check).toBe('weaker');
	});

	it('compares only the head-to-head counts when pref_voting declines to count the poll', () => {
		const engine = counted(rules, options, []);
		expect(
			compare(engine, { winners: undefined, headToHead: headToHeadOf(engine) }),
		).toStrictEqual({
			check: 'none',
			differences: [],
		});
	});
});

describe('Copeland, Borda, Approval and Score', () => {
	it('compare the head-to-head counts, the scores and the options tied for first under Copeland', () => {
		const engine = counted(
			{ method: 'copeland', specVersion: 1, parameters: ranked },
			['alice', 'bob'],
			[['bob']],
		);
		const result: PrefVotingResult = {
			winners: ['bob'],
			totals: totalsOf(engine),
			headToHead: headToHeadOf(engine),
		};
		expect(prefVotingComparisons['copeland/1'](engine, result)).toStrictEqual({
			check: 'full',
			differences: [],
		});
	});

	it.each(['borda/1', 'approval/1', 'score/1'] as const)(
		'compare the totals and the options tied for first under %s',
		(key) => {
			const engine = counted(
				{ method: 'borda', specVersion: 1, parameters: ranked },
				['alice', 'bob'],
				[['bob']],
			);
			expect(
				prefVotingComparisons[key](engine, { winners: ['bob'], totals: totalsOf(engine) }),
			).toStrictEqual({
				check: 'full',
				differences: [],
			});
		},
	);
});
