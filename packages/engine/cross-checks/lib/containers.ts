// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Builds and runs the containers the independent implementations run in (docs/methods/cross-checks.md), through Docker or Podman. A run gets no network and none of the host's folders: its input comes on stdin and its output goes to stdout.

import { spawnSync } from 'node:child_process';
import path from 'node:path';

/** The folder that holds each image's folder, `images/<image>`. */
export const imagesFolder = path.resolve(import.meta.dirname, '../images');

/** A program's output, once it's exited. */
export interface Exited {
	/** Whether it exited with 0, rather than with another code or because a signal stopped it. */
	readonly hasSucceeded: boolean;
	/** What it wrote to stdout. */
	readonly stdout: string;
	/** What it wrote to stderr. */
	readonly stderr: string;
}

/**
Names the program that builds and runs the containers: `DOCKER` when it's set, as `DOCKER=podman`
does, and `docker` otherwise.
@param environment - The environment variables.
@returns The program's name or path.
*/
export function containerEngine(environment: NodeJS.ProcessEnv = process.env): string {
	const named = environment.DOCKER;
	return named === undefined || named === '' ? 'docker' : named;
}

/**
Names the image built from an image's folder.
@param image - The image's folder's name in `images`, such as `pref-voting`.
@returns Its name, such as `polled-answer-cross-checks/pref-voting`.
*/
export function imageName(image: string): string {
	return `polled-answer-cross-checks/${image}`;
}

/**
The arguments that build an image from its folder's `Containerfile`. Building it again changes
nothing unless the folder has, since the engine's build cache keeps each step.
@param image - The image's folder's name in `images`.
@returns The arguments, after the program's name.
*/
export function buildArguments(image: string): string[] {
	const folder = path.join(imagesFolder, image);
	return [
		'build',
		'--quiet',
		'--tag',
		imageName(image),
		'--file',
		path.join(folder, 'Containerfile'),
		folder,
	];
}

/**
The arguments that run an image once, with stdin open, no network, and nothing kept afterwards. Its
program runs under an init process, which passes on the signal that stops a run that takes too
long, since a shell that's the container's first process ignores it.
@param image - The image's folder's name in `images`.
@returns The arguments, after the program's name.
*/
export function runArguments(image: string): string[] {
	return ['run', '--rm', '--interactive', '--init', '--network=none', imageName(image)];
}

/**
How long a container may run before it's stopped, in milliseconds: 20 minutes, more than seven times
the longest run, ConcreteSTV's of New South Wales's Senate poll. A program run synchronously blocks
a cross-check's own timeout, so a run that never ends would never fail without it.
*/
export const runTimeout = 20 * 60 * 1000;

/**
How long an image's build may take before it's stopped, in milliseconds: an hour, for a first build
on a slower machine, which fetches about 1 GB and builds ConcreteSTV, more than 18 times the
slowest build seen, of 3 minutes 21 seconds.
*/
export const buildTimeout = 60 * 60 * 1000;

/**
Runs a program to its end, giving it its input on stdin.
@param program - The program's name or path.
@param parameters - Its arguments.
@param input - What it reads on stdin.
@param timeout - How long it may run before it's stopped, in milliseconds.
@returns Whether it succeeded, and its stdout and stderr.
@throws An {@link Error} when the program can't be started, such as when there's no such program,
or it runs for longer than `timeout`.
*/
export function runProgram(
	program: string,
	parameters: readonly string[],
	input = '',
	timeout = runTimeout,
): Exited {
	const exited = spawnSync(program, parameters, {
		input,
		encoding: 'utf8',
		maxBuffer: 2 ** 30,
		timeout,
	});
	if (exited.error !== undefined) {
		const isTooLong = 'code' in exited.error && exited.error.code === 'ETIMEDOUT';
		throw isTooLong
			? new Error(
					`${program} ${parameters.join(' ')} ran for more than ${String(timeout)} ms.`,
					{
						cause: exited.error,
					},
				)
			: exited.error;
	}
	return {
		hasSucceeded: exited.status === 0,
		stdout: exited.stdout,
		stderr: exited.stderr,
	};
}

/** Runs the program that builds and runs containers, with these arguments and this input, for at most this many milliseconds. */
export type Runner = (parameters: readonly string[], input: string, timeout: number) => Exited;

/**
Runs a program that builds and runs containers.
@param program - The program, {@link containerEngine}'s by default.
@returns A runner of it.
*/
export function containerRunner(program = containerEngine()): Runner {
	return (parameters, input, timeout) => runProgram(program, parameters, input, timeout);
}

/**
Builds an image, or finds it already built, and runs it once. The build may take
{@link buildTimeout}, and the run {@link runTimeout}.
@param image - The image's folder's name in `images`.
@param input - What the image's program reads on stdin.
@param run - Runs the program that builds and runs containers, such as {@link containerRunner}'s.
@returns What the image's program writes to stdout.
@throws An {@link Error} when the build or the run fails, with what it wrote to stderr.
*/
export function runImage(image: string, input: string, run: Runner): string {
	const built = run(buildArguments(image), '', buildTimeout);
	if (!built.hasSucceeded) {
		throw new Error(`Building the image ${image} failed:\n${built.stderr}`);
	}
	const ran = run(runArguments(image), input, runTimeout);
	if (!ran.hasSucceeded) {
		throw new Error(`Running the image ${image} failed:\n${ran.stderr}`);
	}
	return ran.stdout;
}
