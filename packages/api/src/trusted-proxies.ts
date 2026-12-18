// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { isIP } from 'node:net';

// How many bits an address of each IP version has.
const addressBits: Readonly<Record<number, number>> = { 4: 32, 6: 128 };

// Whether a value is an IP address, or a range of them as CIDR notation writes one. A range of every address isn't one, since trusting it would let anyone name the address they're limited by.
function isAddressOrRange(value: string): boolean {
	const [address = '', prefix, ...rest] = value.split('/');
	const bits = addressBits[isIP(address)] ?? 0;
	const isWhole = prefix === undefined;
	const isRange =
		/^\d{1,3}$/v.test(prefix ?? '') && Number(prefix) >= 1 && Number(prefix) <= bits;
	return bits > 0 && rest.length === 0 && (isWhole || isRange);
}

/**
The proxies whose `X-Forwarded-For` the API believes, for Fastify's `trustProxy`: `TRUSTED_PROXIES`, a list of addresses and CIDR ranges, separated by commas. Each address is limited in what it may ask for, so anyone who could name an address of their own choosing could escape the limits. Unset or blank, the API believes no one, and takes each connection's own address.
@param environment - The process's environment variables.
@returns The addresses and ranges, or `false` for none.
@throws A {@link RangeError} when an entry isn't an address or a range, rather than trusting something unexpected.
@example
```ts
trustedProxiesFrom({ TRUSTED_PROXIES: '172.18.0.0/16, ::1' }); // ['172.18.0.0/16', '::1']
```
*/
export function trustedProxiesFrom(
	environment: Readonly<Record<string, string | undefined>>,
): string[] | false {
	const value = environment.TRUSTED_PROXIES?.trim() ?? '';
	if (value === '') {
		return false;
	}
	const entries = value.split(',').map((entry) => entry.trim());
	const wrong = entries.find((entry) => !isAddressOrRange(entry));
	if (wrong !== undefined) {
		throw new RangeError(
			`TRUSTED_PROXIES must be IP addresses or CIDR ranges, separated by commas, and "${wrong}" is neither.`,
		);
	}
	return entries;
}
