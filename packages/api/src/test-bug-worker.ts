// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// For specs alone, never the app: a worker whose every count throws, as a bug in the engine would.

import assert from 'node:assert/strict';
import { parentPort } from 'node:worker_threads';

import { serveTasks } from './worker-pool.ts';

function fail(): never {
	throw new RangeError('A count needs at least one option to elect.');
}

assert.ok(parentPort, 'This module runs only in a worker.');
serveTasks(parentPort, { countOnce: fail, countEach: fail, countChances: fail });
