// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Each line marked `banned` uses one construct that eslint/determinism.ts bans in the engine, the schemas package and the verifier. eslint/determinism.spec.ts lints this file as if it lived in each package. Unmarked lines must pass.

import { randomBytes } from 'node:crypto'; // banned
import { performance as timer } from 'node:perf_hooks'; // banned

export const clock = [
	Date.now(), // banned
	globalThis.Date.now(), // banned
	performance.now(), // banned
	Temporal.Now.instant(), // banned
	timer.timeOrigin,
];

export const randomness = [
	Math.random(), // banned
	crypto.getRandomValues(new Uint8Array(1)), // banned
	globalThis.crypto.randomUUID(), // banned
	randomBytes(1),
];

export const locale = [
	'a'.localeCompare('b'), // banned
	new Intl.Collator('en'), // banned
	(1234.5).toLocaleString(), // banned
	'i'.toLocaleUpperCase(), // banned
	'I'.toLocaleLowerCase(), // banned
];

export const order = [
	[2, 10, 1].sort(), // banned
	[2, 10, 1].toSorted(), // banned
	[2, 10, 1].toSorted((a, b) => a - b),
];
