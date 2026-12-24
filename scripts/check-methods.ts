// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a file in docs/methods/ breaks its rules (scripts/lib/methods-check.ts, which runs the checks in scripts/lib/methods.ts, scripts/lib/scenarios.ts and scripts/lib/merged.ts): the ballot types, the tie-break framework, the templates, the families, the voting criteria, the reference list, the catalogue entries and their spec versions, and the scenarios. A merged version is compared with Git's copy where this branch left the main branch, origin/main or else main, so that it never changes, and so is each catalogue entry and page in docs/ that cites a reference, so that it doesn't come to cite another work, and each scenario's ballot sets, which never change either. Once nothing breaks them, it fails when the catalogue or the scenarios that the API serves aren't the ones they give (scripts/lib/served-files.ts).

import path from 'node:path';

import { servedCatalogue } from './lib/catalogue.ts';
import { checkMethods } from './lib/methods-check.ts';
import { methodsFilesIn } from './lib/methods-reader.ts';
import { servedScenarios } from './lib/scenarios.ts';
import { servedFileViolations } from './lib/served-files.ts';

const files = methodsFilesIn(path.resolve(import.meta.dirname, '..'));
const { made, violations: broken } = checkMethods(files);
const violations = broken ?? [
	...servedFileViolations(files, servedCatalogue, made.catalogue),
	...servedFileViolations(files, servedScenarios, made.scenarios),
];
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
