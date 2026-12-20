// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Counts every scenario in docs/methods/scenarios/, and checks that each elects what it says it does and shows what it says it shows (docs/methods/README.md, "A scenario").

import { readdirSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { describe, expect, it } from 'vitest';

import {
	isCatalogueEntry,
	isScenarioFile,
	isSpecVersionFile,
	type ScenarioBallotSet,
	type ScenarioRules,
} from '../packages/api/src/method-files.ts';
import { ballotsIn } from '../packages/api/src/scenario.ts';
import {
	count,
	countedSpecVersions,
	type Count,
	type CountInput,
} from '../packages/engine/src/count.ts';
import { readText } from './lib/workspace.ts';

const methodsDirectory = path.resolve(import.meta.dirname, '..', 'docs', 'methods');
const directory = path.join(methodsDirectory, 'scenarios');

// A voting method's catalogue entry or one of its spec versions, from docs/methods/specs/.
function specFile<Value>(
	method: string,
	name: string,
	hasShape: (value: unknown) => value is Value,
): Value {
	const file = path.join(methodsDirectory, 'specs', method, `${name}.json`);
	const value: unknown = JSON.parse(readText(file));
	if (!hasShape(value)) {
		throw new TypeError(`${file} doesn't have its shape.`);
	}
	return value;
}

// The spec versions the engine counts whose voting method elects one option.
const electingOne = countedSpecVersions.filter(
	({ method }) => specFile(method, 'method', isCatalogueEntry).elects === 'one',
);

const scenarios = new Map(
	readdirSync(directory).map((name) => {
		const scenario: unknown = JSON.parse(readText(path.join(directory, name)));
		if (!isScenarioFile(scenario)) {
			throw new TypeError(`${name} isn't a scenario.`);
		}
		return [path.basename(name, '.json'), scenario] as const;
	}),
);

// A ballot set's ranked ballots, one by one, each ranking one option at a time.
function rankingsOf(ballotSet: ScenarioBallotSet): string[][] {
	return ballotsIn(ballotSet.ballots) as string[][];
}

// How many ballots have each ranking, written as `Beach > Forest`.
function totalsOf(ballotSet: ScenarioBallotSet): ReadonlyMap<string, number> {
	return new Map(
		ballotSet.ballots.map((group) => [(group.ballot as string[]).join(' > '), group.count]),
	);
}

// Counts a ballot set under some rules, as the sandbox does.
function counted(ballotSet: ScenarioBallotSet, rules: ScenarioRules): Count {
	const { options, lotOrder } = ballotSet;
	return count({
		rules,
		options,
		ballots: ballotsIn(ballotSet.ballots),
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

// The ballot type that the voting methods a ballot set is counted under share.
function ballotTypeOf(ballotSet: ScenarioBallotSet): string | undefined {
	const [first] = ballotSet.counts;
	return electingOne.find(({ method }) => method === first?.rules.method)?.ballotType;
}

// The parameters a ballot set's ballots are counted with, whichever voting method counts them: what its rules set, all together, since each sets the same ones but for those its spec version fixes.
function parametersOf(ballotSet: ScenarioBallotSet): ReadonlyMap<string, unknown> {
	return new Map(ballotSet.counts.flatMap(({ rules }) => Object.entries(rules.parameters)));
}

// Whether a spec version can count a ballot set's ballots, and elects an option without the lot order.
function isSettledBy(
	{ method, specVersion, ballotType }: (typeof electingOne)[number],
	ballotSet: ScenarioBallotSet,
): boolean {
	if (ballotType !== ballotTypeOf(ballotSet)) {
		return false;
	}
	const { fixedParameters = {} } = specFile(method, String(specVersion), isSpecVersionFile);
	const all = parametersOf(ballotSet);
	const fixed = new Map(Object.entries(fixedParameters));
	if (fixed.entries().some(([id, value]) => !isDeepStrictEqual(all.get(id), value))) {
		return false;
	}
	const parameters = Object.fromEntries(all.entries().filter(([id]) => !fixed.has(id)));
	const { trace } = counted(ballotSet, { method, specVersion, parameters });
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
				.filter((specVersion) => isSettledBy(specVersion, ballotSet))
				.map(({ method }) => method);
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
		expect(firstChoices(ballotsIn(all.ballots) as string[])).toStrictEqual(
			firstChoices(rankings),
		);
		expect(firstChoices(ballotsIn(without.ballots) as string[])).toStrictEqual(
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
		expect(electedBy(before, 'instant-runoff')).toBe('Beach');
		expect(electedBy(after, 'instant-runoff')).toBe('River');
		expect(after.options).toStrictEqual(before.options);
		expect(after.lotOrder).toStrictEqual(before.lotOrder);
		const was = totalsOf(before);
		const is = totalsOf(after);
		const rankings = new Set(was.keys());
		const changes = [...rankings.union(is)]
			.map((ballot) => [ballot, (is.get(ballot) ?? 0) - (was.get(ballot) ?? 0)] as const)
			.filter(([, change]) => change !== 0);
		// The two ballots rank the other options in the same order as before.
		expect(new Map(changes)).toStrictEqual(
			new Map([
				['Forest > Beach > River', -2],
				['Beach > Forest > River', 2],
			]),
		);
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
		const single = ballotsIn(ballotSetOf(scenario, 'single-choice').ballots) as string[];
		const rankings = rankingsOf(ballotSetOf(scenario, 'ranked'));
		expect(firstChoices(single)).toStrictEqual(firstChoices(rankings));
	});
});
