// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Where the API is. vite.config.ts lets the pages call it, and count.ts calls it, both from here, so that neither can be changed without the other.

/** The API that visitors' browsers call. */
const production = 'https://api.polledanswer.com';

/**
Gives the address of the API that the pages call.
@param other - The address of another, which a build is given as `VITE_API_ADDRESS`.
@returns The API's origin, such as `https://api.polledanswer.com`.
@throws A {@link TypeError} when the other address isn't one.
@example
```ts
apiAddress('http://localhost:3000/'); // 'http://localhost:3000'
```
*/
export function apiAddress(other?: string): string {
	const { origin } = new URL(other ?? production);
	return origin;
}
