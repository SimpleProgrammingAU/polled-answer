// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Starts the API. Wiring only: every decision is in modules that are tested, and src/main.spec.ts checks it starts and stops.

import { buildApp } from './app.ts';
import { portFrom } from './port.ts';

const app = await buildApp({ logger: true });

// Docker stops a container with SIGTERM, and Ctrl-C sends SIGINT. Closing lets requests in flight finish, then the process exits.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
	process.once(signal, () => {
		void app.close();
	});
}

await app.listen({ host: '0.0.0.0', port: portFrom(process.env) });
