// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { InvalidInputError } from './invalid-input.ts';
import type { BallotProblem } from './validity.ts';

/**
Which of a count's ballots is invalid, and why, as an {@link InvalidBallotError} holds them.
@since 0.1.0
*/
export interface InvalidBallotOptions extends ErrorOptions {
	/** The ballot's place in the count's ballots, counting from 0. */
	readonly index: number;
	/** Every rule the ballot breaks, as `checkBallot` gives them. */
	readonly problems: readonly BallotProblem[];
}

/**
What a count throws when one of its ballots is invalid, so that it fails rather than counting the
ballot or skipping it (ADR 0013). It's an {@link InvalidInputError} at the ballot, `/ballots/<index>`,
whose problems each say where in the ballot they are.
@example
```ts
const error = new InvalidBallotError({ index: 2, problems: [{ rule: 'shape', path: '', message: 'A single-choice ballot is a string, not an array.' }] });
const { index } = error; // 2
const { path } = error; // '/ballots/2'
```
@since 0.1.0
*/
export class InvalidBallotError extends InvalidInputError {
	/** The ballot's place in the count's ballots, counting from 0. */
	readonly index: number;
	/** Every rule the ballot breaks, as `checkBallot` gives them. */
	readonly problems: readonly BallotProblem[];

	/**
	Makes the error for an invalid ballot.
	@param options - Which ballot it is, and every rule it breaks.
	*/
	constructor(options: InvalidBallotOptions) {
		const why = options.problems.map(({ message }) => message).join(' ');
		const at = String(options.index);
		super({
			...options,
			path: `/ballots/${at}`,
			message: `The ballot at index ${at} is invalid. ${why}`,
		});
		this.name = 'InvalidBallotError';
		this.index = options.index;
		this.problems = options.problems;
	}
}
