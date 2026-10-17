// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';

import { describe, expect, it } from 'vitest';

describe('the server process', () => {
	it.each(['SIGTERM', 'SIGINT'] as const)(
		'closes the app and exits cleanly on %s',
		async (signal) => {
			const server = spawn(process.execPath, [path.resolve(import.meta.dirname, 'main.ts')], {
				env: { ...process.env, PORT: '0' },
				stdio: ['ignore', 'pipe', 'inherit'],
			});
			const lines = createInterface({ input: server.stdout });
			for await (const line of lines) {
				if (line.includes('Server listening')) {
					break;
				}
			}

			server.kill(signal);
			await once(server, 'exit');

			expect(server.signalCode).toBeNull();
			expect(server.exitCode).toBe(0);
		},
	);
});
