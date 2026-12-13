// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Builds the page that measures how fast the engine counts in a browser (browser/index.html), and serves it to the network as well, so that a phone can open it (CONTRIBUTING.md, "Performance targets"). The server prints each line of results the page posts to it, so that a phone's results reach the terminal.

import path from 'node:path';

import { defineConfig, type Plugin } from 'vite';

// The most of a posted line the server keeps. Anyone on the network can post one.
const longest = 2000;

// Prints each line of results the page posts to `/results`, without its control characters, which
// could move the terminal's cursor or change what it shows.
function printResults(): Plugin {
	return {
		name: 'print-results',
		configurePreviewServer(server) {
			server.middlewares.use('/results', (request, response) => {
				if (request.method !== 'POST') {
					response.statusCode = 405;
					response.end();
					return;
				}
				let line = '';
				request.setEncoding('utf8');
				request.on('data', (chunk: string) => {
					line = `${line}${chunk}`.slice(0, longest);
				});
				request.on('end', () => {
					process.stdout.write(`${line.replaceAll(/\p{Cc}/gv, ' ')}\n`);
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
	plugins: [printResults()],
});
