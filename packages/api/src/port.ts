// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/**
The port to listen on: `PORT`, or 3000 when it's unset or blank. `0` asks the system for a free port.
@param environment - The process's environment variables.
@returns The port to pass to `listen`.
@throws A {@link RangeError} when `PORT` isn't a whole number from 0 to 65535, rather than listening somewhere unexpected.
@example
```ts
portFrom({ PORT: '8080' }); // 8080
```
@since 0.1.0
*/
export function portFrom(environment: Readonly<Record<string, string | undefined>>): number {
	const value = environment.PORT?.trim() ?? '';
	if (value === '') {
		return 3000;
	}
	const port = Number(value);
	if (!/^\d+$/v.test(value) || port > 65_535) {
		throw new RangeError(`PORT must be a whole number from 0 to 65535, not "${value}".`);
	}
	return port;
}
