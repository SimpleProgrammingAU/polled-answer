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
@example
```ts
const count = load().methods.ranked.length; // 5
```
*/
export const load = (() => {
	const catalogue = catalogueFile as readonly CatalogueMethod[];
	return {
		scenarios: pageScenarios(scenariosFile, catalogue),
		methods: myMethods(catalogue),
	};
}) satisfies PageServerLoad;
