// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What a visitor enters in the BallotEditor, exactly as they typed it. The page checks it, so a number is still text here.

/** An option to fill in. */
export interface EnteredOption {
	/** Tells it from the others, whatever it's named. It's a whole number, as text. */
	readonly id: string;
	/** Its name. */
	name: string;
}

/** A ballot group to fill in. */
export interface EnteredGroup {
	/** Tells it from the others. It's a whole number, as text. */
	readonly id: string;
	/** How many ballots are in it. */
	count: string;
	/** The number beside each option, by the option's `id`. An option with none has nothing here, or an empty text. */
	marks: Record<string, string>;
}

/** Options and ballots to fill in. */
export interface EnteredBallots {
	/** The options, in the poll's order. */
	options: EnteredOption[];
	/** The ballot groups. */
	groups: EnteredGroup[];
	/** The highest `id` that an option or a ballot group has had. The next one gets a higher one, so that nothing kept about one that was removed is taken to be about another. */
	lastId: number;
}

/**
Writes what an option is called until it has a name.
@param index - Its place among the options, from 0.
@returns "Option" and its number, from 1.
@example
```ts
optionLabel(0); // 'Option 1'
```
*/
export function optionLabel(index: number): string {
	return `Option ${String(index + 1)}`;
}

/**
Writes what a ballot group is called.
@param index - Its place among the ballot groups, from 0.
@returns "Ballot group" and its number, from 1.
@example
```ts
groupLabel(1); // 'Ballot group 2'
```
*/
export function groupLabel(index: number): string {
	return `Ballot group ${String(index + 1)}`;
}

/**
Names the field that holds an option's name.
@param option - The option's `id`.
@returns The field's `id` on the page.
@example
```ts
nameField('2'); // 'option-2'
```
*/
export function nameField(option: string): string {
	return `option-${option}`;
}

/**
Names the field that holds how many ballots are in a ballot group.
@param group - The group's `id`.
@returns The field's `id` on the page.
@example
```ts
countField('4'); // 'ballots-4'
```
*/
export function countField(group: string): string {
	return `ballots-${group}`;
}

/**
Names the box beside an option in a ballot group.
@param group - The group's `id`.
@param option - The option's `id`.
@returns The box's `id` on the page.
@example
```ts
markField('4', '2'); // 'ballots-4-option-2'
```
*/
export function markField(group: string, option: string): string {
	return `${countField(group)}-${nameField(option)}`;
}

function nextId(ballots: EnteredBallots): string {
	ballots.lastId += 1;
	return String(ballots.lastId);
}

/**
Adds an option with no name.
@param ballots - What's entered, which this changes.
@returns The `id` of the field for its name.
@example
```ts
addOption({ options: [{ id: '1', name: 'Zoo' }], groups: [], lastId: 1 }); // 'option-2'
```
*/
export function addOption(ballots: EnteredBallots): string {
	const id = nextId(ballots);
	ballots.options.push({ id, name: '' });
	return nameField(id);
}

/**
Adds a ballot group with nothing filled in.
@param ballots - What's entered, which this changes.
@returns The `id` of the field for how many ballots are in it.
@example
```ts
addGroup({ options: [], groups: [], lastId: 0 }); // 'ballots-1'
```
*/
export function addGroup(ballots: EnteredBallots): string {
	const id = nextId(ballots);
	ballots.groups.push({ id, count: '', marks: {} });
	return countField(id);
}

/**
Takes away an option, and the number beside it on every ballot. The other numbers stay as they are, since only the visitor knows what they'd change them to.
@param ballots - What's entered, which this changes.
@param option - The option's `id`.
@example
```ts
const ballots = { options: [{ id: '1', name: 'Zoo' }], groups: [{ id: '1', count: '3', marks: { 1: '1' } }], lastId: 1 };
removeOption(ballots, '1');
const { options } = ballots; // []
```
*/
export function removeOption(ballots: EnteredBallots, option: string): void {
	ballots.options = ballots.options.filter(({ id }) => id !== option);
	for (const group of ballots.groups) {
		group.marks = Object.fromEntries(
			Object.entries(group.marks).filter(([id]) => id !== option),
		);
	}
}

/**
Takes away a ballot group.
@param ballots - What's entered, which this changes.
@param group - The group's `id`.
@example
```ts
const ballots = { options: [], groups: [{ id: '1', count: '3', marks: {} }], lastId: 1 };
removeGroup(ballots, '1');
const { groups } = ballots; // []
```
*/
export function removeGroup(ballots: EnteredBallots, group: string): void {
	ballots.groups = ballots.groups.filter(({ id }) => id !== group);
}
