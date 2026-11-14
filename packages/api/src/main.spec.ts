// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';

import { describe, expect, it, onTestFinished } from 'vitest';

// Starts the server, on a port the system picks, and waits until it's listening. It's stopped when
// the test finishes, if it's still running.
async function start(): Promise<{
	readonly server: ChildProcess;
	readonly exited: Promise<unknown[]>;
}> {
	const server = spawn(process.execPath, [path.resolve(import.meta.dirname, 'main.ts')], {
		env: { ...process.env, PORT: '0' },
		stdio: ['ignore', 'pipe', 'inherit'],
	});
	onTestFinished(() => {
		server.kill();
	});
	// Waiting from the start, because a server that crashes on startup can exit before its output closes, and the test would then wait out its timeout.
	const exited = once(server, 'exit');
	const lines = createInterface({ input: server.stdout });
	let isListening = false;
	for await (const line of lines) {
		if (line.includes('Server listening')) {
			isListening = true;
			break;
		}
	}
	expect(isListening, 'the server exited before it was listening').toBe(true);
	return { server, exited };
}

describe('the server process', () => {
	it('starts and listens', async () => {
		const { server, exited } = await start();
		server.kill();
		await exited;
	});

	// Windows has no signals to send another process, so `kill` ends the server at once, whatever the
	// signal, and its clean close can't be seen. Docker's SIGTERM is a Linux one, which CI checks, and
	// Ctrl-C at a Windows console still sends the server SIGINT.
	it.skipIf(process.platform === 'win32').each(['SIGTERM', 'SIGINT'] as const)(
		'closes the app and exits cleanly on %s',
		async (signal) => {
			const { server, exited } = await start();
			server.kill(signal);
			await exited;

			expect(server.signalCode).toBeNull();
			expect(server.exitCode).toBe(0);
		},
	);
});
