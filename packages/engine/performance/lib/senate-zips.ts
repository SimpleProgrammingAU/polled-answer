// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the name of a state's or territory's formal preferences zip in the Senate's golden dataset says (docs/methods/datasets.md, "Australian Senate election, 2025"), for timing its count (performance/senate.ts).

// The AEC's file names.
// cspell:ignore formalpreferences

/** A Senate state's or territory's poll, as its formal preferences zip names it. */
export interface SenateZip {
	/** The state or territory, as the AEC abbreviates it, such as `NSW`. */
	readonly state: string;
	/** How many seats it fills: two for a territory, six for a state. */
	readonly seats: number;
	/** The name of the formal preferences file in the zip. */
	readonly csv: string;
}

// Each state's and territory's seats, as the golden dataset's Ballots table gives them.
const seatsOf = new Map([
	['NSW', 6],
	['VIC', 6],
	['QLD', 6],
	['WA', 6],
	['SA', 6],
	['TAS', 6],
	['ACT', 2],
	['NT', 2],
]);

const zipName = /^aec-senate-formalpreferences-31496-(?<state>[A-Z]+)\.zip$/v;

/**
Reads the name of a state's or territory's formal preferences zip, as the AEC names it, such as
`aec-senate-formalpreferences-31496-NSW.zip`.
@param file - The zip's name, without its folder.
@returns Its state or territory, the seats it fills, and the name of the file in it.
@throws A {@link RangeError} when the name isn't the AEC's for a state's or territory's formal preferences zip.
*/
export function senateZip(file: string): SenateZip {
	const state = zipName.exec(file)?.groups?.state ?? '';
	const seats = seatsOf.get(state);
	if (seats === undefined) {
		throw new RangeError(
			`${file} isn't named as the AEC names a state's formal preferences zip, such as aec-senate-formalpreferences-31496-NSW.zip.`,
		);
	}
	return { state, seats, csv: `aec-senate-formalpreferences-31496-${state}.csv` };
}
