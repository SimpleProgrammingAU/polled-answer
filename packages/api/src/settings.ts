// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { portFrom } from './port.ts';
import { trustedProxiesFrom } from './trusted-proxies.ts';

/**
What an operator sets, as the API takes it.
@since 0.2.0
*/
export interface Settings {
	/** The port to listen on. */
	readonly port: number;
	/** The proxies whose `X-Forwarded-For` the API believes, or `false` for none. */
	readonly trustProxy: string[] | false;
}

/**
Reads every setting the API has. `.env.example` describes each one, `compose.yml` passes each one to the container, and the API's README and the deployment guide list them. `deployment-files.spec.ts` fails when any of the four has a different list.
@param environment - The process's environment variables.
@returns What each is set to, or its default when it's unset or blank.
@throws A {@link RangeError} when one has a value the API can't use, rather than starting with something unexpected.
@example
```ts
settingsFrom({ PORT: '8080' }); // { port: 8080, trustProxy: false }
```
@since 0.2.0
*/
export function settingsFrom(environment: Readonly<Record<string, string | undefined>>): Settings {
	return { port: portFrom(environment), trustProxy: trustedProxiesFrom(environment) };
}
