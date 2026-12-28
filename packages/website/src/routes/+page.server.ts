// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import catalogueFile from '@polledanswer/api/catalogue.json' with { type: 'json' };
import scenariosFile from '@polledanswer/api/scenarios.json' with { type: 'json' };
import type { CatalogueMethod } from '@polledanswer/api/src/catalogue.ts';

import { myMethods, pageScenarios } from '../scenarios.ts';
import type { PageServerLoad } from './$types';

/**
Reads what the page shows of the API's files, while the page is built.
@returns The scenarios, and the voting methods for a visitor's own ballots.
@throws A {@link RangeError} when a file lacks something that the page needs, which stops the build: the scenario it opens on, or a voting method.
@example
```ts
const count = load().methods.ranked.length; // 5
```
*/
export const load = (() => {
	const catalogue = catalogueFile as readonly CatalogueMethod[];
	return {
		/** Every scenario, with the one that the page opens on first. */
		scenarios: pageScenarios(scenariosFile, catalogue),
		/** The voting methods that count a visitor's own ballots. */
		methods: myMethods(catalogue),
	};
}) satisfies PageServerLoad;
