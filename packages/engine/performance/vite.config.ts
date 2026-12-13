// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Builds the page that measures how fast the engine counts in a browser (browser/index.html), and serves it to the network as well, so that a phone can open it (CONTRIBUTING.md, "Performance targets"). The server prints each line of measurements the page posts to it, so that a phone's measurements reach the terminal.

import path from 'node:path';

import { defineConfig, type Plugin } from 'vite';

import { isFromPage, printableLine } from './lib/printable-lines.ts';

// Prints each line of measurements the page posts to `/measurements`, made safe to print first,
// since anyone on the network can post one. It refuses a line another page posts from a browser on
// the machine or the network, which could pass for a phone's. Vite's own check of the Host header
// comes after this, so it can't.
function printMeasurements(): Plugin {
	return {
		name: 'print-measurements',
		configurePreviewServer(server) {
			server.middlewares.use('/measurements', (request, response) => {
				if (request.method !== 'POST') {
					response.statusCode = 405;
					response.end();
					return;
				}
				if (!isFromPage(request.headers.origin, request.headers.host)) {
					response.statusCode = 403;
					response.end();
					return;
				}
				let line = '';
				request.setEncoding('utf8');
				request.on('data', (chunk: string) => {
					line = printableLine(`${line}${chunk}`);
				});
				request.on('end', () => {
					process.stdout.write(`${line}\n`);
					response.statusCode = 204;
					response.end();
				});
			});
		},
	};
}

export default defineConfig({
	root: path.join(import.meta.dirname, 'browser'),
	build: { outDir: path.join(import.meta.dirname, 'dist'), emptyOutDir: true },
	worker: { format: 'es' },
	preview: { host: true, port: 4173, strictPort: true },
	plugins: [printMeasurements()],
});
