// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Each state and territory in the Senate's golden dataset (docs/methods/datasets.md, "Australian Senate election, 2025"): the seats it fills, and the names the AEC gives its formal preferences.

// The AEC's file names.
// cspell:ignore formalpreferences

/** How many seats each state and territory fills, as the golden dataset's Ballots table gives them, the most ballots first. */
export const senateSeats = {
	NSW: 6,
	VIC: 6,
	QLD: 6,
	WA: 6,
	SA: 6,
	TAS: 6,
	ACT: 2,
	NT: 2,
} as const;

/** A state or territory, as the AEC abbreviates it, such as `NSW`. */
export type SenateState = keyof typeof senateSeats;

/** Every state and territory, the most ballots first. */
export const senateStates = Object.keys(senateSeats) as readonly SenateState[];

/**
Gives the name of a state's or territory's formal preferences zip.
@param state - The state or territory.
@returns The name, such as `aec-senate-formalpreferences-31496-NSW.zip`.
*/
export function preferencesZip(state: SenateState): string {
	return `aec-senate-formalpreferences-31496-${state}.zip`;
}

/**
Gives the name of the formal preferences file in a state's or territory's zip.
@param state - The state or territory.
@returns The name, such as `aec-senate-formalpreferences-31496-NSW.csv`.
*/
export function preferencesCsv(state: SenateState): string {
	return `aec-senate-formalpreferences-31496-${state}.csv`;
}

/**
Finds which state's or territory's formal preferences zip a file is, by its name.
@param file - The zip's name, without its folder.
@returns Its state or territory.
@throws A {@link RangeError} when the name isn't the AEC's for a state's or territory's formal preferences zip.
*/
export function senateStateOf(file: string): SenateState {
	const state = senateStates.find((each) => preferencesZip(each) === file);
	if (state === undefined) {
		throw new RangeError(
			`${file} isn't named as the AEC names a state's formal preferences zip, such as ${preferencesZip('NSW')}.`,
		);
	}
	return state;
}
