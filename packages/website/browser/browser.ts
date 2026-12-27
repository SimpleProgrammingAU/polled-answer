// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What the browser checks share: a browser, and the built files to open in it.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, onTestFinished } from 'vitest';

const packages = path.join(import.meta.dirname, '../..');

/** A folder of files to open in a browser. */
export interface Site {
	/** The folder's path. */
	readonly folder: string;
	/** The command that builds it, if it has to be built. */
	readonly build?: string;
}

/** The website, as visitors get it. */
export const website: Site = {
	folder: path.join(packages, 'website/dist'),
	build: 'pnpm --filter @polledanswer/website build',
};

/** The design system's documentation. */
export const storybook: Site = {
	folder: path.join(packages, 'design-system/dist/storybook'),
	build: 'pnpm --filter @polledanswer/design-system build:docs',
};

/** The design system's own files, whose examples need no build. */
export const designSystem: Site = { folder: path.join(packages, 'design-system') };

/** The name of every example. Each is a component's but Cover's, which is a picture of the design system for claude.ai. */
export const exampleNames: readonly string[] = readdirSync(
	path.join(designSystem.folder, 'components'),
	{ withFileTypes: true },
)
	.filter((entry) => entry.isDirectory())
	.map(({ name }) => name);

const contentTypes: Readonly<Record<string, string>> = {
	'.css': 'text/css',
	'.html': 'text/html; charset=utf-8',
	'.ico': 'image/x-icon',
	'.js': 'text/javascript',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.woff2': 'font/woff2',
};

// Serves a folder's files as a plain web server does, which is how the website runs.
async function serve(folder: string): Promise<{ url: string; close: () => void }> {
	const root = path.resolve(folder);
	const server = createServer((request, response) => {
		const { pathname } = new URL(request.url ?? '/', 'http://localhost');
		const asked = path.join(root, decodeURIComponent(pathname));
		const file = pathname.endsWith('/') ? path.join(asked, 'index.html') : asked;
		if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
			response.writeHead(404).end();
			return;
		}
		const type = contentTypes[path.extname(file)] ?? 'application/octet-stream';
		response.writeHead(200, { 'content-type': type }).end(readFileSync(file));
	});
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve);
	});
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${String(port)}`,
		close: () => {
			server.close();
			server.closeAllConnections();
		},
	};
}

/** A page that a check has opened. */
export interface Opened {
	/** The page. */
	readonly page: Page;
	/** What went wrong on it since: each error it logged, and each file it asked another site for. */
	readonly problems: readonly string[];
}

/**
Starts a browser and a server of a site for a spec, and stops them after it.
@param site - The site, which has to be built already.
@returns Opens a page, by its path or a whole address, in a window of its own that no other test shares.
*/
export function browserFor({ folder, build }: Site): (url: string) => Promise<Opened> {
	let browser: Browser;
	let server: Awaited<ReturnType<typeof serve>>;
	beforeAll(async () => {
		if (!existsSync(folder)) {
			throw new Error(`There's no ${folder}. Run ${String(build)} first.`);
		}
		server = await serve(folder);
		browser = await chromium.launch();
	});
	afterAll(async () => {
		await browser.close();
		server.close();
	});
	return async (url) => {
		const context = await browser.newContext();
		onTestFinished(async () => {
			await context.close();
		});
		const page = await context.newPage();
		const problems: string[] = [];
		page.on('console', (message) => {
			if (message.type() === 'error') {
				problems.push(message.text());
			}
		});
		page.on('pageerror', (error) => {
			problems.push(error.message);
		});
		page.on('request', (request) => {
			if (/^https?:/v.test(request.url()) && !request.url().startsWith(server.url)) {
				problems.push(`asks ${request.url()} for a file`);
			}
		});
		const address = new URL(url, server.url);
		await page.goto(address.href);
		return { page, problems };
	};
}
