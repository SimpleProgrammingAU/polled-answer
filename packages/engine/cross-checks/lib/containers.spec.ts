// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Building and running the cross-checks' containers, offline: the arguments each step takes, a program run with its input, and how a build or a run that fails is reported.

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
	buildArguments,
	buildTimeout,
	containerEngine,
	containerRunner,
	imageName,
	imagesFolder,
	runArguments,
	runImage,
	runProgram,
	runTimeout,
	type Exited,
	type Runner,
} from './containers.ts';

describe('containerEngine', () => {
	it.each([
		[{}, 'docker'],
		[{ DOCKER: '' }, 'docker'],
		[{ DOCKER: 'podman' }, 'podman'],
	])('takes %j to name %s', (environment, program) => {
		expect(containerEngine(environment)).toBe(program);
	});
});

describe('the arguments', () => {
	it("build an image from its folder's Containerfile, tagged with its name", () => {
		const folder = path.join(imagesFolder, 'pref-voting');
		expect(buildArguments('pref-voting')).toStrictEqual([
			'build',
			'--quiet',
			'--tag',
			'polled-answer-cross-checks/pref-voting',
			'--file',
			path.join(folder, 'Containerfile'),
			folder,
		]);
		expect(imageName('pref-voting')).toBe('polled-answer-cross-checks/pref-voting');
	});

	it('run an image once, with stdin, an init process and no network', () => {
		expect(runArguments('concrete-stv')).toStrictEqual([
			'run',
			'--rm',
			'--interactive',
			'--init',
			'--network=none',
			'polled-answer-cross-checks/concrete-stv',
		]);
	});

	it('find the images in the folder beside lib', () => {
		expect(path.basename(imagesFolder)).toBe('images');
		expect(path.basename(path.dirname(imagesFolder))).toBe('cross-checks');
	});
});

describe('runProgram', () => {
	it('gives a program its input, and gives back its output and that it failed', () => {
		const echo =
			'process.stdin.on("data", (data) => process.stdout.write(data)); process.stderr.write("noted"); process.exitCode = 3;';
		expect(runProgram(process.execPath, ['-e', echo], 'hello')).toStrictEqual({
			hasSucceeded: false,
			stdout: 'hello',
			stderr: 'noted',
		});
	});

	it('runs a program with no input', () => {
		const ran = runProgram(process.execPath, ['-e', 'process.stdout.write("ran")']);
		expect(ran).toStrictEqual({ hasSucceeded: true, stdout: 'ran', stderr: '' });
	});

	it('says that a program failed when a signal stops it', () => {
		const stopped = runProgram(process.execPath, [
			'-e',
			'process.kill(process.pid, "SIGKILL")',
		]);
		expect(stopped.hasSucceeded).toBe(false);
	});

	it('stops a program that runs for too long, and throws', () => {
		const parameters = ['-e', 'setTimeout(() => {}, 60_000)'];
		expect(() => runProgram(process.execPath, parameters, '', 200)).toThrow(
			`${process.execPath} -e setTimeout(() => {}, 60_000) ran for more than 200 ms.`,
		);
		expect(runTimeout).toBe(20 * 60 * 1000);
	});

	it("throws when the program can't be started", () => {
		expect(() => runProgram(path.join(imagesFolder, 'no-such-program'), [])).toThrow(/ENOENT/v);
	});
});

describe('containerRunner', () => {
	it('runs the program it names, with the arguments and input it is given', () => {
		const run = containerRunner(process.execPath);
		const echo = 'process.stdin.on("data", (data) => process.stdout.write(data));';
		expect(run(['-e', echo], 'built', runTimeout).stdout).toBe('built');
	});

	it('stops the program at the timeout it is given', () => {
		const run = containerRunner(process.execPath);
		expect(() => run(['-e', 'setTimeout(() => {}, 60_000)'], '', 200)).toThrow(
			/ran for more than 200 ms\./v,
		);
	});

	it("runs DOCKER's program, or docker's", () => {
		expect(containerRunner()).toBeTypeOf('function');
	});
});

// How a program exited.
function exited(hasSucceeded: boolean, stdout = '', stderr = ''): Exited {
	return { hasSucceeded, stdout, stderr };
}

// A runner whose builds succeed and whose runs fail, writing to stderr.
const failingRun: Runner = (parameters) =>
	parameters[0] === 'build' ? exited(true) : exited(false, '', 'Traceback');

describe('runImage', () => {
	it('builds the image within an hour, then runs it with the input within 20 minutes, and gives back its output', () => {
		const calls: (readonly [readonly string[], string, number])[] = [];
		const output = runImage('pref-voting', 'polls', (parameters, input, timeout) => {
			calls.push([parameters, input, timeout]);
			return exited(true, parameters[0] === 'run' ? `counted ${input}` : '');
		});
		expect(output).toBe('counted polls');
		expect(calls).toStrictEqual([
			[buildArguments('pref-voting'), '', buildTimeout],
			[runArguments('pref-voting'), 'polls', runTimeout],
		]);
		expect(buildTimeout).toBe(60 * 60 * 1000);
	});

	it('fails with what the build wrote when the build fails', () => {
		expect(() => runImage('pref-voting', '', () => exited(false, '', 'no base image'))).toThrow(
			'Building the image pref-voting failed:\nno base image',
		);
	});

	it('fails with what the run wrote when the run fails', () => {
		expect(() => runImage('pref-voting', '', failingRun)).toThrow(
			'Running the image pref-voting failed:\nTraceback',
		);
	});
});
