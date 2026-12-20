// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a file in docs/methods/ breaks its rules (scripts/lib/methods.ts): the ballot types, the tie-break framework, the templates, the families, the voting criteria, the reference list, the catalogue entries and their spec versions, and the scenarios (scripts/lib/scenarios.ts). A merged version is compared with Git's copy where this branch left the main branch, origin/main or else main, so that it never changes, and so is each catalogue entry and page in docs/ that cites a reference, so that it doesn't come to cite another work, and each scenario's ballot sets, which never change either. Once nothing breaks them, it fails when the catalogue that the API serves isn't the one they give (scripts/lib/catalogue.ts).

import path from 'node:path';

import { catalogueViolations } from './lib/catalogue.ts';
import { methodsFilesIn } from './lib/methods-reader.ts';
import { methodsViolations } from './lib/methods.ts';
import { scenariosViolations } from './lib/scenarios.ts';

const files = methodsFilesIn(path.resolve(import.meta.dirname, '..'));
const broken = [...methodsViolations(files), ...scenariosViolations(files)];
const violations = broken.length === 0 ? catalogueViolations(files) : broken;
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
