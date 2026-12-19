// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each of the sandbox's workers runs. Wiring only: counting.ts says what they do, and worker-pool.ts how they're asked.

import assert from 'node:assert/strict';
import { parentPort } from 'node:worker_threads';

import { countingTasks } from './counting.ts';
import { serveTasks } from './worker-pool.ts';

assert.ok(parentPort, 'This module runs only in a worker.');
serveTasks(parentPort, countingTasks);
