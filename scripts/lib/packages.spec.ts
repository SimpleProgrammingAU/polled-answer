// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { workspacePackages } from './packages.ts';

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
