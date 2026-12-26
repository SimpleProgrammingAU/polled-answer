// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/**
Where a count's input can't be counted, and why, as an {@link InvalidInputError} holds them.
@since 0.2.0
*/
export interface InvalidInputOptions extends ErrorOptions {
	/**
	Where in the input, as a JSON Pointer (RFC 6901) into it: `/rules/method`, `/rules/specVersion`,
	`/rules/parameters` or a parameter in it, such as `/rules/parameters/marked`, `/options` or an
	option, such as `/options/2`, `/lotOrder` or an entry in it, or `/ballots/<index>` for a ballot.
	*/
	readonly path: string;
	/** Why it can't be counted, for a person to read. Its wording may change. */
	readonly message: string;
}

/**
What a count, or a check of a ballot, throws when what it's given can't be counted, such as a voting
method the engine doesn't count, a parameter its spec version doesn't take, an option named twice,
or an invalid ballot. It says where in the input the mistake is, so that whoever sent it can be told
what to fix. It's a {@link RangeError}, as the engine's other errors are, but any other `RangeError`
from a count is a bug in the engine, never a mistake in its input.
@example
```ts
const error = new InvalidInputError({ path: '/options/1', message: "A poll's options must each be different." });
const { path } = error; // '/options/1'
```
@since 0.2.0
*/
export class InvalidInputError extends RangeError {
	/** Where in the input the mistake is, as a JSON Pointer (RFC 6901) into it. */
	readonly path: string;

	/**
	Makes the error for a mistake in a count's input.
	@param options - Where the mistake is, and why it can't be counted.
	*/
	constructor(options: InvalidInputOptions) {
		super(options.message, options);
		this.name = 'InvalidInputError';
		this.path = options.path;
	}
}
