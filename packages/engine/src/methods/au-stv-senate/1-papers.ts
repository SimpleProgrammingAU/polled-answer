// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

/**
How a poll's Senate ballot papers are laid out: a square below the line for each option, and a
square above the line for each group, as Australian Senate STV's spec version 1 describes the paper
(docs/methods/specs/au-stv-senate/1.md, "Senate ballot papers").
@since 0.1.0
*/
export interface SenateBallotPaperLayout {
	/** Every option, each with a square below the line, in the paper's order. */
	readonly options: readonly OptionIdentifier[];
	/**
	Each group above the line, in the paper's order: its options, two or more, which are next to
	each other in the paper's order, from the top of the group down. An option in no group has no
	square above the line.
	*/
	readonly groups: readonly (readonly OptionIdentifier[])[];
}

/**
The marks on one Senate ballot paper, each square's as it's recorded: the whole number written in
it, or `undefined` when it's blank. A tick or a cross is recorded as the number 1. Squares beyond
the end of either list are blank, so a list can leave off the blank squares at its end.
@since 0.1.0
*/
export interface SenateBallotPaperMarks {
	/** The mark in each group's square above the line, in the layout's order of the groups. */
	readonly aboveTheLine: readonly (number | undefined)[];
	/** The mark in each option's square below the line, in the layout's order of the options. */
	readonly belowTheLine: readonly (number | undefined)[];
}

/**
What a formal Senate ballot paper gives: where it counts, and the ballot it counts as.
@since 0.1.0
*/
export interface SenateBallotPaperReading {
	/** Whether the paper counts below the line or above it. */
	readonly counts: 'below' | 'above';
	/** The ranked ballot it gives, which ranks no options equally. */
	readonly ballot: readonly OptionIdentifier[];
}

/**
Makes a reader of a poll's Senate ballot papers, which turns each paper's marks into a ranked
ballot, or finds the paper informal, as Australian Senate STV's spec version 1 says
(docs/methods/specs/au-stv-senate/1.md, "Senate ballot papers"). On each side of the line, the
squares numbered 1, 2, 3 and so on count, up to the first number that's missing or repeated. A
paper with at least six counted squares below the line, or every one of them when it has six or
fewer, counts below the line, and ranks those options in the order of their numbers. Otherwise, a
paper with a counted square above the line counts above it, and ranks each such group's options,
the groups in the order of their numbers and each group's from the top down. Any other paper is
informal, and gives no ballot.
@param layout - The papers' options below the line, and their groups above it.
@returns A reader that takes one paper's marks, and gives where it counts and its ballot, or `undefined` when it's informal. It throws a {@link RangeError} when a mark isn't a safe integer, or when either list of marks is longer than the paper's squares on that side of the line.
@throws A {@link RangeError} when the layout lists no option, an identifier that isn't a string or is empty, or an option twice, or when a group has fewer than two options, an option the layout doesn't list, or options that aren't next to each other in the paper's order, from the top of the group down, after the groups before it.
@example
```ts
const read = senateBallotPaperReader({ options: ['alice', 'bob', 'carol', 'dave'], groups: [['alice', 'bob'], ['carol', 'dave']] });
const reading = read({ aboveTheLine: [2, 1], belowTheLine: [] }); // { counts: 'above', ballot: ['carol', 'dave', 'alice', 'bob'] }
```
@since 0.1.0
*/
export function senateBallotPaperReader(
	layout: SenateBallotPaperLayout,
): (marks: SenateBallotPaperMarks) => SenateBallotPaperReading | undefined {
	checkLayout(layout);
	const { options, groups } = layout;
	// Rule 2: at least six counted squares below the line, or every one when there are six or fewer.
	const formalBelow = Math.min(6, options.length);
	return ({ aboveTheLine, belowTheLine }): SenateBallotPaperReading | undefined => {
		// Both sides first, so that a mark that isn't a safe integer is refused wherever it is.
		const below = countedSquares(options, belowTheLine, 'below');
		const above = countedSquares(groups, aboveTheLine, 'above');
		if (below.length < formalBelow) {
			// Rules 3, 5 and 6: a paper that isn't formal below the line counts above it when it has a
			// counted square there, and is otherwise informal.
			return above.length > 0 ? { counts: 'above', ballot: above.flat() } : undefined;
		}
		// Rule 4: a paper that's formal below the line counts there, whatever it has above it.
		return { counts: 'below', ballot: below };
	};
}

// Refuses a layout that doesn't describe a Senate ballot paper: one with no options, an option that
// isn't an identifier or is listed twice, or a group that isn't two or more options next to each
// other in the paper's order, from the top of the group down, after the groups before it.
function checkLayout({ options, groups }: SenateBallotPaperLayout): void {
	if (options.length === 0) {
		throw new RangeError('A Senate ballot paper has at least one option below the line.');
	}
	// Each option's place in the paper's order, from 0.
	const places = new Map<unknown, number>();
	for (const [place, option] of options.entries()) {
		// A caller in JavaScript, or with JSON, could pass anything.
		if (typeof option !== 'string' || option === '') {
			throw new RangeError("An option's identifier is a string that isn't empty.");
		}
		if (places.has(option)) {
			throw new RangeError(`A Senate ballot paper lists ${JSON.stringify(option)} twice.`);
		}
		places.set(option, place);
	}
	// The first place in the paper's order that the next group may start at.
	let next = 0;
	for (const group of groups) {
		if (group.length < 2) {
			throw new RangeError('A group above the line has two or more options.');
		}
		let previous = next;
		for (const [index, option] of group.entries()) {
			const place = places.get(option);
			if (place === undefined) {
				throw new RangeError(
					`A group above the line has ${JSON.stringify(option)}, which the paper doesn't list below the line.`,
				);
			}
			const isInOrder = index === 0 ? place >= next : place === previous + 1;
			if (!isInOrder) {
				throw new RangeError(
					"A group above the line has options next to each other in the paper's order, from the top of the group down, after the groups before it.",
				);
			}
			previous = place;
		}
		next = previous + 1;
	}
}

// Rule 1: the counted squares on one side of the line, in the order of their numbers: those
// numbered 1, 2, 3 and so on, up to the last number that's in exactly one square, with each number
// below it in exactly one square too. Gives what each counted square stands for, an option below
// the line or a group's options above it.
function countedSquares<Square>(
	squares: readonly Square[],
	marks: readonly (number | undefined)[],
	side: SenateBallotPaperReading['counts'],
): Square[] {
	if (marks.length > squares.length) {
		throw new RangeError(
			`A paper has ${String(squares.length)} squares ${side} the line, but ${String(marks.length)} marks there.`,
		);
	}
	const marked: { readonly square: Square; readonly mark: number }[] = [];
	for (const [index, square] of squares.entries()) {
		const mark = marks[index];
		if (mark === undefined) {
			continue;
		}
		// A caller in JavaScript, or with JSON, could pass anything.
		if (!Number.isSafeInteger(mark)) {
			throw new RangeError(
				`A square's mark is a whole number, recorded as a safe integer, not ${String(mark)}.`,
			);
		}
		marked.push({ square, mark });
	}
	const byNumber = Map.groupBy(marked, ({ mark }) => mark);
	const counted: Square[] = [];
	for (let number = 1; ; number += 1) {
		const [first, ...others] = byNumber.get(number) ?? [];
		if (first === undefined || others.length > 0) {
			return counted;
		}
		counted.push(first.square);
	}
}
