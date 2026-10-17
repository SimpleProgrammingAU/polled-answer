// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Starts the API. Wiring only: every decision is in modules that are tested.

import { buildApp } from './app.ts';

const app = await buildApp({ logger: true });
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? '3000') });
