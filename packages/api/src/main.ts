// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Starts the API. Wiring only: every decision is in modules that are tested, and src/main.spec.ts checks it starts and stops.

import { once } from 'node:events';

import { buildApp } from './app.ts';
import { portFrom } from './port.ts';
import { trustedProxiesFrom } from './trusted-proxies.ts';

// Docker stops a container with SIGTERM, and Ctrl-C sends SIGINT. Either is heard from the start, but the app closes only once it has started, since closing it mid-start would fail the start.
const stopped = Promise.race([once(process, 'SIGTERM'), once(process, 'SIGINT')]);

const app = await buildApp({ logger: true, trustProxy: trustedProxiesFrom(process.env) });
await app.listen({ host: '0.0.0.0', port: portFrom(process.env) });

// Closing lets requests in flight finish, then the process exits. A failed close ends it with the error, as a failed start does.
await stopped;
await app.close();
