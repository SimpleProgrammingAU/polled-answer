// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when something in packages/design-system breaks its rules (scripts/lib/design-system.ts): a token that isn't whole, two colours that are too close to read, a stylesheet with a value of its own or without its licence's header, a token that nothing uses, a component without its guidelines or an example, an icon drawn differently from its file, or a tokens.css that isn't what tokens.json gives.

import path from 'node:path';

import { designSystemViolations } from './lib/design-system.ts';

const violations = await designSystemViolations(path.resolve(import.meta.dirname, '..'));
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
