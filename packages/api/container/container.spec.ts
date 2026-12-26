// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The container test (CONTRIBUTING.md, "Container test"): builds the image and starts it as an operator does, with compose.yml, then checks what nothing in `pnpm check` can: that the image holds all the API needs, that the API works locked down, and that stopping the container lets a count finish.

import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { containerEngine } from '../../engine/cross-checks/lib/containers.ts';
import { largestComparison } from '../src/test-sandbox.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const engine = containerEngine();

async function run(parameters: readonly string[], environment: NodeJS.ProcessEnv = {}) {
	const { stdout } = await promisify(execFile)(engine, [...parameters], {
		cwd: root,
		env: { ...process.env, ...environment },
		maxBuffer: 2 ** 26,
	});
	return stdout;
}

// A port nobody is using. The network's range is still compose.yml's, so a deployment on the same computer has to be stopped first.
async function freePort(): Promise<number> {
	const server = createServer().listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address() as AddressInfo;
	server.close();
	await once(server, 'close');
	return port;
}

const port = String(await freePort());

// Runs Compose on compose.yml, in a project of its own and with an image of its own. Naming the files leaves out a compose.override.yml, and setting both settings leaves out a .env: a blank one takes compose.yml's default.
async function compose(parameters: readonly string[], trustedProxies = ''): Promise<string> {
	const project = ['--project-name', 'polled-answer-test'];
	const files = ['--file', 'compose.yml', '--file', 'packages/api/container/compose.test.yml'];
	return run(['compose', ...project, ...files, ...parameters], {
		PORT: port,
		TRUSTED_PROXIES: trustedProxies,
	});
}

async function inContainer(command: string): Promise<string> {
	return compose(['exec', '--no-TTY', 'api', 'sh', '-c', command]);
}

async function logs(): Promise<string> {
	return compose(['logs', '--no-log-prefix', 'api']);
}

async function ask(route: string, options?: RequestInit): Promise<Response> {
	return fetch(`http://127.0.0.1:${port}${route}`, options);
}

async function compareBallots(body: string): Promise<Response> {
	return ask('/v1/compare', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body,
	});
}

// The address the API takes a request to have come from, when a proxy says it came from this one.
async function addressLogged(forwardedFor: string): Promise<string | undefined> {
	const route = `/v1/methods?limit=1&cursor=${forwardedFor}`;
	await ask(route, { headers: { 'X-Forwarded-For': forwardedFor } });
	const logged = await logs();
	const line = logged.split(/\r?\n/v).find((text) => text.includes(route));
	return /"remoteAddress":"(?<address>[^"]+)"/v.exec(line ?? '')?.groups?.address;
}

beforeAll(async () => {
	// Docker waits until its own health check passes, and fails when it doesn't. Podman's first check comes 30 seconds after the start.
	try {
		await compose(['up', '--detach', '--build', '--wait']);
	} catch (error) {
		// The API's log says why it didn't start, and afterAll removes it with the container.
		try {
			console.error(await logs());
		} catch {
			// A build that fails leaves no container, so there's no log.
		}
		throw error;
	}
});

afterAll(async () => {
	await compose(['down', '--timeout', '1', '--rmi', 'all']);
});

describe('the image', () => {
	it("holds no specs, nothing that only they need, and nobody's settings", async () => {
		const held = await inContainer('find . -type f; ls node_modules/.pnpm');
		expect(held).toContain('packages/api/src/main.ts');
		expect(held).not.toMatch(
			/\.spec\.ts|packages\/api\/src\/test-|^\.\/\.env|^vitest@|^typescript@/mv,
		);
	});
});

describe('the container', () => {
	it("runs as a user who isn't root, and can't change its own files", async () => {
		await expect(inContainer('id -un')).resolves.toBe('node\n');
		await expect(inContainer('touch /app/file')).rejects.toThrow('Read-only file system');
	});

	it.each(['/health', '/v1/methods', '/v1/scenarios'])('answers %s', async (route) => {
		const { status } = await ask(route);
		expect(status).toBe(200);
	});

	it("counts a scenario's ballots, in a worker", async () => {
		const response = await ask('/v1/scenarios/alaska-2022');
		const { ballotSets } = (await response.json()) as {
			readonly ballotSets: readonly { readonly comparison: unknown }[];
		};
		const { status } = await compareBallots(JSON.stringify(ballotSets[0]?.comparison));
		expect(status).toBe(200);
	});

	it("believes a proxy on its network about a request's address, by default", async () => {
		await expect(addressLogged('203.0.113.7')).resolves.toBe('203.0.113.7');
	});

	it('believes only the proxies it is told to', async () => {
		await compose(['up', '--detach'], '192.0.2.1');
		await vi.waitFor(async () => ask('/health'), 30_000);
		await expect(addressLogged('203.0.113.8')).resolves.toMatch(/^10\.213\.77\.\d+$/v);
	});

	it('answers a count that is running when it is stopped, then exits cleanly', async () => {
		const container = await compose(['ps', '--quiet', 'api']);
		const body = largestComparison();
		// Each answer's status, in the order they arrive. Eight counts take the workers a few seconds, so that a slow stop still arrives while they're busy.
		const statuses: number[] = [];
		const answers = Array.from({ length: 8 }, async () => {
			const { status } = await compareBallots(body);
			statuses.push(status);
		});
		await vi.waitFor(async () => {
			await expect(logs()).resolves.toContain('/v1/compare');
		}, 10_000);
		// A request is logged once its headers arrive, just before its count starts.
		await wait(100);
		await compose(['stop']);
		await Promise.all(answers);
		// Those still waiting are refused at once, so the last to arrive was running.
		expect(new Set(statuses)).toStrictEqual(new Set([200, 503]));
		expect(statuses.at(-1)).toBe(200);
		const exitCode = await run([
			'inspect',
			'--format',
			'{{.State.ExitCode}}',
			container.trim(),
		]);
		expect(exitCode.trim()).toBe('0');
	});
});
