// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// A visitor's own ballots: what's wrong with what they entered, what to count once nothing is, and keeping it all in the browser's tab, where it goes when the tab closes.

import { ballotsIn, ranksOf, type BallotGroup } from '@polledanswer/design-system/ballots.ts';
import {
	countField,
	groupLabel,
	markField,
	nameField,
	optionLabel,
	type EnteredBallots,
	type EnteredGroup,
	type EnteredOption,
} from '@polledanswer/design-system/entered-ballots.ts';
import { keepText, keptText } from '@polledanswer/design-system/storage.ts';

import type { Countable } from './scenarios.ts';
import { messages } from './words.ts';

/**
The most a visitor can enter, which the API always takes in one request.
@enum
*/
export const mostEntered = {
	/** Options to elect from. */
	options: 10,
	/** Ballot groups. */
	groups: 30,
	/** Ballots, over every ballot group. */
	ballots: 10_000,
} as const;

/** A visitor's own ballots, and what the page keeps with them. */
export interface MyBallots {
	/** What's in the editor. */
	entered: EnteredBallots;
	/** What was in it before the visitor changed anything, as {@link writtenOut} gives it. */
	startedAs: string;
	/** The options, by their `id`, in the order that breaks ties. It has no options until the first count, unless the ballots are copied. */
	lotOrder: readonly string[];
}

/** Something wrong with what's entered. */
export interface Issue {
	/** The `id` of the field it's about. */
	readonly field: string;
	/** Where that is, in words, such as "Ballot group 2, Wombat". */
	readonly place: string;
	/** What to do about it. */
	readonly message: string;
	/** Whether it's only that something isn't filled in yet, which isn't wrong until the visitor asks for a count. */
	readonly isUnfilled: boolean;
}

/**
Writes out what's entered, so that it can be told from what it was. An empty box is the same as one that was never filled in, and an option or a ballot group is the same as one that was removed, once it's filled in the same.
@param entered - What's in the editor.
@returns The same text for the same ballots.
@example
```ts
writtenOut({ options: [{ id: '1', name: 'Zoo' }], groups: [], lastId: 1 }); // '{"options":["Zoo"],"groups":[]}'
```
*/
export function writtenOut({ options, groups }: EnteredBallots): string {
	return JSON.stringify({
		options: options.map(({ name }) => name),
		groups: groups.map(({ count, marks }) => [count, options.map(({ id }) => marks[id] ?? '')]),
	});
}

function startingWith(entered: EnteredBallots, lotOrder: readonly string[]): MyBallots {
	return { entered, startedAs: writtenOut(entered), lotOrder };
}

/**
Gives the editor with nothing filled in.
@returns Three options and a ballot group.
@example
```ts
const { entered } = noBallots();
const count = entered.options.length; // 3
```
*/
export function noBallots(): MyBallots {
	return startingWith(
		{
			options: ['1', '2', '3'].map((id) => ({ id, name: '' })),
			groups: [{ id: '1', count: '', marks: {} }],
			lastId: 3,
		},
		[],
	);
}

/**
Says whether ballots can be copied into the editor: each ranks its options, none of them equally, and there aren't too many.
@param ballotSet - The ballots, and their options.
@returns Whether they can.
@example
```ts
canCopy({ options: ['Zoo', 'Museum'], ballots: [{ count: 2, ballot: 'Zoo' }] }); // false
```
*/
export function canCopy({ options, ballots }: Pick<Countable, 'options' | 'ballots'>): boolean {
	return (
		options.length <= mostEntered.options &&
		ballots.length <= mostEntered.groups &&
		ballotsIn(ballots) <= mostEntered.ballots &&
		ballots.every(
			({ ballot }) =>
				typeof ballot !== 'string' && ranksOf(ballot).every((rank) => rank.length === 1),
		)
	);
}

/**
Copies ballots into the editor, with the lot order they were counted with.
@param ballotSet - The ballots, which {@link canCopy} allows.
@returns What to put in the editor.
@example
```ts
const { entered } = copyOf({ options: ['Zoo', 'Museum'], lotOrder: ['Zoo', 'Museum'], ballots: [{ count: 3, ballot: ['Museum', 'Zoo'] }] });
const [{ marks } = {}] = entered.groups; // { 1: '2', 2: '1' }
```
*/
export function copyOf({
	options,
	ballots,
	lotOrder,
}: Pick<Countable, 'options' | 'ballots' | 'lotOrder'>): MyBallots {
	const idOf = (option: string): string => String(options.indexOf(option) + 1);
	return startingWith(
		{
			options: options.map((name) => ({ id: idOf(name), name })),
			groups: ballots.map(({ count, ballot }, index) => {
				const places = ranksOf(ballot).flatMap((rank, place) =>
					rank.map((option) => [idOf(option), String(place + 1)] as const),
				);
				return {
					id: String(index + 1),
					count: String(count),
					marks: Object.fromEntries(places),
				};
			}),
			lastId: Math.max(options.length, ballots.length),
		},
		lotOrder.map((option) => idOf(option)),
	);
}

/**
Counts the ballot groups that have anything in them.
@param entered - What's in the editor.
@returns How many there are.
@example
```ts
groupsFilledIn({ options: [], groups: [{ id: '1', count: ' ', marks: { 1: '' } }], lastId: 1 }); // 0
```
*/
export function groupsFilledIn({ groups }: EnteredBallots): number {
	return groups.filter(({ count, marks }) =>
		[count, ...Object.values(marks)].some((text) => text.trim() !== ''),
	).length;
}

// Reads a whole number from 1, however it's spaced, with or without commas between its thousands. Anything else is `NaN`.
function wholeNumber(text: string): number {
	const digits = text.trim();
	const isWhole = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/v.test(digits);
	const number = isWhole ? Number(digits.replaceAll(',', '')) : 0;
	return number > 0 ? number : NaN;
}

// Names are the same however they're spaced or capitalised, since a visitor couldn't tell them apart at a glance.
function nameKey(name: string): string {
	return name.trim().replaceAll(/\s+/gv, ' ').normalize('NFC').toLocaleLowerCase('en-AU');
}

function nameIssues(options: readonly EnteredOption[]): Issue[] {
	const seen = new Set<string>();
	return options.flatMap(({ id, name }, index) => {
		const key = nameKey(name);
		const isUnfilled = key === '';
		if (!isUnfilled && !seen.has(key)) {
			seen.add(key);
			return [];
		}
		return {
			field: nameField(id),
			place: optionLabel(index),
			message: isUnfilled ? messages.noName : messages.sameName,
			isUnfilled,
		};
	});
}

interface Mark {
	readonly option: EnteredOption;
	/** The number in the box, or `NaN` when it's something else. */
	readonly place: number;
}

// What's in a ballot's boxes, from its first choice. An empty box is left out.
function marksOf({ marks }: EnteredGroup, options: readonly EnteredOption[]): Mark[] {
	return options
		.map((option) => ({ option, text: (marks[option.id] ?? '').trim() }))
		.filter(({ text }) => text !== '')
		.map(({ option, text }) => ({ option, place: wholeNumber(text) }))
		.toSorted((a, b) => a.place - b.place);
}

function saying(marks: readonly Mark[], message: string): (readonly [string, string])[] {
	return marks.map(({ option }) => [option.id, message]);
}

// The message for each of a ballot's boxes that needs one, by its option. Only the first kind of mistake found is reported, since fixing it can change the rest: something that isn't a place, then a place used more than once, then a place that's skipped.
function markMessages(marks: readonly Mark[], last: number): ReadonlyMap<string, string> {
	const wrong = marks.filter(({ place }) => !(place <= last));
	if (wrong.length > 0) {
		return new Map(saying(wrong, messages.notAPlace(last)));
	}
	const repeated = Map.groupBy(marks, ({ place }) => place)
		.entries()
		.filter(([, those]) => those.length > 1)
		.flatMap(([place, those]) => saying(those, messages.repeated(place, those.length)))
		.toArray();
	if (repeated.length > 0) {
		return new Map(repeated);
	}
	const skipped = marks.findIndex(({ place }, index) => place !== index + 1);
	return new Map(
		skipped === -1
			? []
			: saying(marks.slice(skipped, skipped + 1), messages.skipped(skipped + 1)),
	);
}

function countIssue(group: EnteredGroup, place: string, before: number): Issue[] {
	const { ballots } = mostEntered;
	const count = wholeNumber(group.count);
	const field = countField(group.id);
	if (Number.isNaN(count)) {
		const isUnfilled = group.count.trim() === '';
		return [{ field, place, message: messages.notACount, isUnfilled }];
	}
	// Only the group that takes the total past the most is wrong, not each one after it.
	return before <= ballots && before + count > ballots
		? [{ field, place, message: messages.tooManyBallots(ballots), isUnfilled: false }]
		: [];
}

function markIssues(
	group: EnteredGroup,
	place: string,
	options: readonly EnteredOption[],
): Issue[] {
	const marks = marksOf(group, options);
	const isUnfilled = marks.length === 0;
	const wrong = isUnfilled
		? new Map(options.slice(0, 1).map(({ id }) => [id, messages.noPlaces]))
		: markMessages(marks, options.length);
	return options.flatMap(({ id, name }, index) => {
		const message = wrong.get(id);
		const option = name.trim() || optionLabel(index);
		return message === undefined
			? []
			: { field: markField(group.id, id), place: `${place}, ${option}`, message, isUnfilled };
	});
}

function groupIssues({ options, groups }: EnteredBallots): Issue[] {
	let total = 0;
	return groups.flatMap((group, index) => {
		const place = groupLabel(index);
		const before = total;
		total += wholeNumber(group.count) || 0;
		return [...countIssue(group, place, before), ...markIssues(group, place, options)];
	});
}

/**
Finds everything that has to be fixed before the ballots can be counted.
@param entered - What's in the editor.
@returns Each thing that's wrong, in the order of their fields, with one at most for each field.
@example
```ts
const issues = issuesIn({ options: [{ id: '1', name: 'Zoo' }], groups: [{ id: '1', count: '3', marks: { 1: '1' } }], lastId: 1 }); // []
```
*/
export function issuesIn(entered: EnteredBallots): Issue[] {
	return [...nameIssues(entered.options), ...groupIssues(entered)];
}

/**
Reads the ballots, to count them.
@param entered - What's in the editor, with nothing left to fix.
@returns The options and the ballots, each ballot with its first choice first.
@example
```ts
const { ballots } = ballotsFrom({ options: [{ id: '1', name: 'Zoo' }, { id: '2', name: 'Museum' }], groups: [{ id: '1', count: '3', marks: { 1: '2', 2: '1' } }], lastId: 2 });
const [{ ballot } = {}] = ballots; // ['Museum', 'Zoo']
```
*/
export function ballotsFrom({
	options,
	groups,
}: EnteredBallots): Pick<Countable, 'options' | 'ballots'> {
	const named = options.map(({ id, name }) => ({ id, name: name.trim() }));
	return {
		options: named.map(({ name }) => name),
		ballots: groups.map((group) => {
			return {
				count: wholeNumber(group.count),
				ballot: marksOf(group, named).map(({ option }) => option.name),
			};
		}),
	};
}

/**
Gives what each voter would mark if they could mark only one option, and marked the one they rank first.
@param ballots - The ballots, which rank options.
@returns As many ballots, each with one option.
@example
```ts
const [{ ballot } = {}] = firstChoicesOf([{ count: 3, ballot: ['Museum', 'Zoo'] }]); // 'Museum'
```
*/
export function firstChoicesOf(ballots: readonly BallotGroup[]): BallotGroup[] {
	return ballots.map(({ count, ballot }) => {
		const [first = ''] = ranksOf(ballot).flat();
		return { count, ballot: first };
	});
}

const key = 'my-ballots';

/**
Keeps the ballots in the browser's tab, for a visitor who comes back to the page or loads it again. Nothing is kept while there's nothing entered.
@param mine - What the visitor entered, and its lot order.
@param storage - Gives the tab's storage. It's a function because reading `sessionStorage` throws when the browser refuses it.
@example
```ts
const kept = new Map<string, string>();
keepBallots(noBallots(), () => ({ setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }));
const { size } = kept; // 0
```
*/
export function keepBallots(
	mine: MyBallots,
	storage: () => Pick<Storage, 'setItem' | 'removeItem'>,
): void {
	const isEmpty = writtenOut(mine.entered) === noBallots().startedAs;
	keepText(key, isEmpty ? undefined : JSON.stringify(mine), storage);
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null;
}

function isListOf<Item>(value: unknown, isItem: (item: unknown) => item is Item): value is Item[] {
	return Array.isArray(value) && value.every((item) => isItem(item));
}

function isText(value: unknown): value is string {
	return typeof value === 'string';
}

function isOption(value: unknown): value is EnteredOption {
	return isRecord(value) && isText(value.id) && isText(value.name);
}

function isGroup(value: unknown): value is EnteredGroup {
	return (
		isRecord(value) &&
		isText(value.id) &&
		isText(value.count) &&
		isRecord(value.marks) &&
		Object.values(value.marks).every((mark) => isText(mark))
	);
}

function areDistinct(ids: readonly string[]): boolean {
	const { size } = new Set(ids);
	return size === ids.length;
}

// Whether the editor can show these: no more than there can be, each with an `id` of its own that one added later won't get.
function canShow(items: readonly { readonly id: string }[], most: number, lastId: number): boolean {
	return (
		items.length <= most &&
		areDistinct(items.map(({ id }) => id)) &&
		items.every(({ id }) => /^[1-9]\d*$/v.test(id) && Number(id) <= lastId)
	);
}

function isEntered(value: unknown): value is EnteredBallots {
	return (
		isRecord(value) &&
		isListOf(value.options, isOption) &&
		isListOf(value.groups, isGroup) &&
		Number.isSafeInteger(value.lastId) &&
		canShow(value.options, mostEntered.options, Number(value.lastId)) &&
		canShow(value.groups, mostEntered.groups, Number(value.lastId))
	);
}

function isMyBallots(value: unknown): value is MyBallots {
	return (
		isRecord(value) &&
		isEntered(value.entered) &&
		isText(value.startedAs) &&
		isListOf(value.lotOrder, isText) &&
		areDistinct(value.lotOrder)
	);
}

function read(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/**
Reads the ballots that {@link keepBallots} kept.
@param storage - Gives the tab's storage.
@returns The ballots, or nothing when there are none, or when this version of the page couldn't have kept them.
@example
```ts
const mine = keptBallots(() => ({ getItem: () => null })); // undefined
```
*/
export function keptBallots(storage: () => Pick<Storage, 'getItem'>): MyBallots | undefined {
	const mine = read(keptText(key, storage) ?? '');
	return isMyBallots(mine) ? mine : undefined;
}
