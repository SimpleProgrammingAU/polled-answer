// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { documentedDirectories, packageVersion, workspacePackages } from './packages.ts';

describe('workspacePackages', () => {
	it('lists the repository’s packages', () => {
		expect(workspacePackages(path.resolve(import.meta.dirname, '..', '..'))).toEqual([
			'api',
			'engine',
			'verifier',
		]);
	});

	it('skips a stray file and a folder without a package.json', () => {
		const root = mkdtempSync(path.join(tmpdir(), 'packages-'));
		onTestFinished(() => {
			rmSync(root, { recursive: true });
		});
		const packages = path.join(root, 'packages');
		for (const name of ['web', 'api', 'leftover/coverage']) {
			mkdirSync(path.join(packages, name), { recursive: true });
		}
		writeFileSync(path.join(packages, 'web', 'package.json'), '{}');
		writeFileSync(path.join(packages, 'api', 'package.json'), '{}');
		writeFileSync(path.join(packages, '.DS_Store'), '');
		expect(workspacePackages(root)).toEqual(['api', 'web']);
	});
});

describe('packageVersion', () => {
	it("reads a package's version from its package.json", () => {
		expect(
			packageVersion(path.resolve(import.meta.dirname, '..', '..', 'packages', 'api')),
		).toMatch(/^\d+\.\d+\.\d+/v);
	});

	it.each(['{}', '{ "version": 1 }'])("reads '' from a package.json of %s", (manifest) => {
		const directory = mkdtempSync(path.join(tmpdir(), 'version-'));
		onTestFinished(() => {
			rmSync(directory, { recursive: true });
		});
		writeFileSync(path.join(directory, 'package.json'), manifest);
		expect(packageVersion(directory)).toBe('');
	});
});

describe('documentedDirectories', () => {
	it("lists the tooling's directories, then each package's", () => {
		expect(documentedDirectories(path.resolve(import.meta.dirname, '..', '..'))).toEqual([
			{ versionedBy: '.', directories: ['eslint', 'scripts'] },
			{
				versionedBy: 'packages/api',
				directories: ['packages/api/src', 'packages/api/scripts'],
			},
			{
				versionedBy: 'packages/engine',
				directories: ['packages/engine/src', 'packages/engine/scripts'],
			},
			{
				versionedBy: 'packages/verifier',
				directories: ['packages/verifier/src', 'packages/verifier/scripts'],
			},
		]);
	});
});
