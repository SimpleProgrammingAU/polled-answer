// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Counts every scenario in docs/methods/scenarios/, and checks that each elects what it says it does and shows what it says it shows (docs/methods/README.md, "A scenario").

import { readdirSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { describe, expect, it } from 'vitest';

import {
	isScenarioFile,
	type ScenarioBallotSet,
	type ScenarioRules,
} from '../packages/api/src/method-files.ts';
import {
	count,
	countedSpecVersions,
	type Count,
	type CountInput,
} from '../packages/engine/src/count.ts';
import { readText } from './lib/workspace.ts';

const directory = path.resolve(import.meta.dirname, '..', 'docs', 'methods', 'scenarios');

// The voting methods that elect one option, by the ballot type each counts, of those the engine counts.
const electingOne = countedSpecVersions.filter(({ method }) => method !== 'au-stv-senate');

const scenarios = new Map(
	readdirSync(directory).map((name) => {
		const scenario: unknown = JSON.parse(readText(path.join(directory, name)));
		if (!isScenarioFile(scenario)) {
			throw new TypeError(`${name} isn't a scenario.`);
		}
		return [path.basename(name, '.json'), scenario] as const;
	}),
);

// Every ballot of a ballot set, one by one.
function ballotsOf({ ballots }: ScenarioBallotSet): unknown[] {
	return ballots.flatMap(({ count: times, ballot }) =>
		Array.from({ length: times }, () => ballot),
	);
}

// A ballot set's ranked ballots, one by one, each ranking one option at a time.
function rankingsOf(ballotSet: ScenarioBallotSet): string[][] {
	return ballotsOf(ballotSet) as string[][];
}

// Counts a ballot set under some rules, as the sandbox does.
function counted(ballotSet: ScenarioBallotSet, rules: ScenarioRules): Count {
	const { options, lotOrder } = ballotSet;
	return count({
		rules,
		options,
		ballots: ballotsOf(ballotSet),
		lotOrder,
	} as unknown as CountInput);
}

// One of a scenario's ballot sets.
function ballotSetOf(scenario: string, id: string): ScenarioBallotSet {
	const found = scenarios.get(scenario)?.ballotSets.find((ballotSet) => ballotSet.id === id);
	if (found === undefined) {
		throw new RangeError(`${scenario} has no ballot set ${id}.`);
	}
	return found;
}

// What a voting method elects from a ballot set, as the scenario says, which the first test checks.
function electedBy(ballotSet: ScenarioBallotSet, method: string): string | undefined {
	return ballotSet.counts.find(({ rules }) => rules.method === method)?.elected[0];
}

// How many ballots rank one option above another, when each ballot ranks options one at a time. An option left unranked is below every ranked one.
function preferring(ballotSet: ScenarioBallotSet, one: string, other: string): number {
	return rankingsOf(ballotSet).filter((ballot) => {
		const place = ballot.indexOf(one);
		const otherPlace = ballot.indexOf(other);
		return place !== -1 && (otherPlace === -1 || place < otherPlace);
	}).length;
}

// The options that more ballots prefer to each other option than the other way round: the Condorcet winner, or none.
function condorcetWinners(ballotSet: ScenarioBallotSet): string[] {
	const { options } = ballotSet;
	return options.filter((one) => {
		return options.every((other) => {
			return (
				other === one ||
				preferring(ballotSet, one, other) > preferring(ballotSet, other, one)
			);
		});
	});
}

// How many ballots mark each option first, or only, whatever order the ballots are in.
function firstChoices(ballots: readonly (string | readonly string[])[]): Map<string, number> {
	const totals = new Map<string, number>();
	for (const ballot of ballots) {
		const first = typeof ballot === 'string' ? ballot : String(ballot[0]);
		totals.set(first, (totals.get(first) ?? 0) + 1);
	}
	return totals;
}

// The ballot type a voting method counts.
function ballotTypeOf(method: string | undefined): string | undefined {
	return electingOne.find((each) => each.method === method)?.ballotType;
}

// Whether a voting method counts a ballot set's ballot type, can count its ballots, and elects an option without the lot order. Each ballot set's rules all set the same parameters, but for instant-runoff's, which fix `equalRankings` at `false`.
function isSettledBy(method: string, ballotSet: ScenarioBallotSet): boolean {
	const [first] = ballotSet.counts;
	if (ballotTypeOf(method) !== ballotTypeOf(first?.rules.method)) {
		return false;
	}
	const { marked, equalRankings } = Object.assign(
		{},
		...ballotSet.counts.map(({ rules }) => rules.parameters),
	) as Readonly<Record<string, unknown>>;
	if (method === 'instant-runoff' && equalRankings === true) {
		return false;
	}
	const ranked = method === 'instant-runoff' ? { marked } : { marked, equalRankings };
	const parameters = method === 'plurality' ? {} : ranked;
	const { trace } = counted(ballotSet, { method, specVersion: 1, parameters });
	return trace.events.every(({ type }) => type !== 'TieBroken');
}

const ballotSets = [...scenarios].flatMap(([scenario, { ballotSets: each }]) =>
	each.map((ballotSet) => ({ scenario, id: ballotSet.id, ballotSet })),
);
const counts = ballotSets.flatMap(({ scenario, id, ballotSet }) => {
	return ballotSet.counts.map(({ rules, elected }) => {
		return {
			scenario,
			id,
			ballotSet,
			rules,
			elected,
			method: rules.method,
		};
	});
});

describe('every scenario', () => {
	it.each(counts)(
		'elects what it says: $scenario, $id, $method',
		({ ballotSet, rules, elected }) => {
			expect(counted(ballotSet, rules).result.elected).toStrictEqual(elected);
		},
	);

	it.each(ballotSets)(
		'is counted under every voting method that can: $scenario, $id',
		({ scenario, ballotSet }) => {
			const listed = new Set(ballotSet.counts.map(({ rules }) => rules.method));
			const able = electingOne
				.map(({ method }) => method)
				.filter((method) => isSettledBy(method, ballotSet));
			// Copeland's tie is what the cycle shows.
			const expected = scenario === 'condorcet-cycle' ? [...able, 'copeland'] : able;
			expect(listed).toStrictEqual(new Set(expected));
		},
	);
});

describe('spoiler-effect', () => {
	const all = ballotSetOf('spoiler-effect', 'three-options');
	const without = ballotSetOf('spoiler-effect', 'without-the-aquarium');
	const ranked = ballotSetOf('spoiler-effect', 'ranked');

	it("changes Plurality's winner by removing an option that isn't elected", () => {
		expect(all.options.filter((option) => !without.options.includes(option))).toStrictEqual([
			'Aquarium',
		]);
		const winners = [electedBy(all, 'plurality'), electedBy(without, 'plurality')];
		expect(winners).toStrictEqual(['Museum', 'Zoo']);
		expect(electedBy(ranked, 'instant-runoff')).toBe('Zoo');
	});

	it('has the same voters in each ballot set', () => {
		const rankings = rankingsOf(ranked);
		expect(firstChoices(ballotsOf(all) as string[])).toStrictEqual(firstChoices(rankings));
		expect(firstChoices(ballotsOf(without) as string[])).toStrictEqual(
			firstChoices(
				rankings.map((ballot) => ballot.filter((option) => option !== 'Aquarium')),
			),
		);
	});
});

describe.each([
	['centre-squeeze', 'ranked', '21°'],
	['alaska-2022', 'one-in-a-thousand', 'Begich, Nick'],
])('%s', (scenario, id, squeezed) => {
	const ballotSet = ballotSetOf(scenario, id);

	it('has a Condorcet winner that instant-runoff eliminates first', () => {
		expect(condorcetWinners(ballotSet)).toStrictEqual([squeezed]);
		const rules = ballotSet.counts.find(({ rules: { method } }) => method === 'instant-runoff');
		const { trace } = counted(ballotSet, rules?.rules ?? expect.fail('It has no such count.'));
		const excluded = trace.events.find((event) => event.type === 'OptionExcluded');
		expect(excluded?.option).toBe(squeezed);
	});
});

describe('condorcet-cycle', () => {
	const pizza = ballotSetOf('condorcet-cycle', 'pizza-first');
	const sushi = ballotSetOf('condorcet-cycle', 'sushi-first');

	it('has no Condorcet winner', () => {
		expect(condorcetWinners(pizza)).toStrictEqual([]);
	});

	it("changes only Copeland's winner, by changing only the lot order", () => {
		expect(sushi.ballots).toStrictEqual(pizza.ballots);
		expect(sushi.options).toStrictEqual(pizza.options);
		const changed = pizza.counts
			.map(({ rules }) => rules.method)
			.filter((method) => electedBy(pizza, method) !== electedBy(sushi, method));
		expect(changed).toStrictEqual(['copeland']);
		expect(electedBy(pizza, 'copeland')).toBe(pizza.lotOrder[0]);
		expect(electedBy(sushi, 'copeland')).toBe(sushi.lotOrder[0]);
	});
});

describe('monotonicity-failure', () => {
	const before = ballotSetOf('monotonicity-failure', 'before');
	const after = ballotSetOf('monotonicity-failure', 'after');

	it("makes instant-runoff's winner lose by moving it up on two ballots, and changing nothing else", () => {
		const winner = electedBy(before, 'instant-runoff');
		expect(winner).toBe('Beach');
		expect(electedBy(after, 'instant-runoff')).toBe('River');
		const was = rankingsOf(before);
		const is = rankingsOf(after);
		expect(is).toHaveLength(was.length);
		const moved = was.flatMap((ballot, index) => {
			const now = is[index] ?? [];
			return isDeepStrictEqual(ballot, now) ? [] : [{ ballot, now }];
		});
		expect(moved).toHaveLength(2);
		for (const { ballot, now } of moved) {
			expect(now.indexOf(String(winner))).toBeLessThan(ballot.indexOf(String(winner)));
			const others = (each: readonly string[]) => each.filter((option) => option !== winner);
			expect(others(now)).toStrictEqual(others(ballot));
		}
	});
});

describe('same-ballots-different-winners', () => {
	it('elects four different options', () => {
		const elected = ['ranked', 'single-choice'].flatMap((id) => {
			return ballotSetOf('same-ballots-different-winners', id).counts.flatMap(
				(each) => each.elected,
			);
		});
		const different = new Set(elected);
		expect(different.size).toBe(4);
	});
});

describe('debian-2006', () => {
	it('elects one option under Borda, and another under every Condorcet method', () => {
		const ballotSet = ballotSetOf('debian-2006', 'all-ballots');
		expect(electedBy(ballotSet, 'borda')).toBe('Steve McIntyre');
		const condorcet = ['schulze', 'ranked-pairs', 'copeland'];
		expect(condorcet.map((method) => electedBy(ballotSet, method))).toStrictEqual(
			condorcet.map(() => 'Anthony Towns'),
		);
	});
});

describe.each(['centre-squeeze', 'same-ballots-different-winners'])('%s', (scenario) => {
	it("has single-choice ballots that mark the same voters' first choices", () => {
		const single = ballotsOf(ballotSetOf(scenario, 'single-choice')) as string[];
		const rankings = rankingsOf(ballotSetOf(scenario, 'ranked'));
		expect(firstChoices(single)).toStrictEqual(firstChoices(rankings));
	});
});
