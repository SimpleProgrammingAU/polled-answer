// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What the browser checks share: a browser, and the built files to open in it.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { afterAll, beforeAll, onTestFinished } from 'vitest';

import { apiAddress } from '../src/api-address.ts';

const packages = path.join(import.meta.dirname, '../..');

/** A folder of files to open in a browser. */
export interface Site {
	/** The folder's path. */
	readonly folder: string;
	/** The command that builds it, if it has to be built. */
	readonly build?: string;
	/** The other server that its pages may ask, by its origin. */
	readonly api?: string;
}

/** The website, as visitors get it. */
export const website: Site = {
	folder: path.join(packages, 'website/dist'),
	build: 'pnpm --filter @polledanswer/website build',
	api: apiAddress(),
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

function isFile(file: string): boolean {
	return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

// Serves a folder's files as a plain web server does, which is how the website runs. Like NGINX in front of the website, it finds a page by its address without .html, and answers for a file that isn't there with 404.html, when the site has one.
async function serve(folder: string): Promise<{ url: string; close: () => void }> {
	const root = path.resolve(folder);
	const server = createServer((request, response) => {
		const { pathname } = new URL(request.url ?? '/', 'http://localhost');
		const asked = path.join(root, decodeURIComponent(pathname));
		const candidates = pathname.endsWith('/')
			? [path.join(asked, 'index.html')]
			: [asked, `${asked}.html`];
		const file = candidates.find((candidate) => isFile(candidate));
		if (!file?.startsWith(root + path.sep)) {
			const missing = path.join(root, '404.html');
			response.writeHead(404, { 'content-type': contentTypes['.html'] });
			response.end(existsSync(missing) ? readFileSync(missing) : undefined);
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

/**
Waits until a page of the website answers a visitor. SvelteKit adds the element that this waits for once the page's code runs.
@param page - The page.
*/
export async function untilRunning(page: Page): Promise<void> {
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
}

/** A page that a check has opened. */
export interface Opened {
	/** The page. */
	readonly page: Page;
	/** What went wrong on it since: each error it logged, and each file it asked another site for. */
	readonly problems: readonly string[];
}

/** How to open a page. */
export interface OpenOptions {
	/** What the visitor's browser is like, such as one that runs no JavaScript. */
	readonly context?: BrowserContextOptions;
	/** Runs before the page is asked for, such as to answer its requests. */
	readonly before?: (page: Page) => Promise<void>;
}

/**
Starts a browser and a server of a site for a spec, and stops them after it.
@param site - The site, which has to be built already.
@returns Opens a page, by its path or a whole address, in a window of its own that no other test shares.
*/
export function browserFor({
	folder,
	build,
	api,
}: Site): (url: string, options?: OpenOptions) => Promise<Opened> {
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
	return async (url, { context: visitor, before } = {}) => {
		const context = await browser.newContext(visitor);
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
			const { origin, protocol } = new URL(request.url());
			const isElsewhere = origin !== server.url && origin !== api;
			if (isElsewhere && /^https?:/v.test(protocol)) {
				problems.push(`asks ${request.url()} for a file`);
			}
		});
		const address = new URL(url, server.url);
		await before?.(page);
		await page.goto(address.href);
		return { page, problems };
	};
}
