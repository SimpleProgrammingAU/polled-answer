// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { dependencyViolations } from './dependencies.ts';

describe('dependencyViolations', () => {
	it('accepts an engine without dependencies and a verifier with only allowed ones', () => {
		expect(
			dependencyViolations(
				{},
				{
					dependencies: {
						'@noble/curves': '^2.0.0',
						'@noble/hashes': '^2.0.0',
						'@polledanswer/engine': 'workspace:*',
					},
				},
			),
		).toEqual([]);
	});

	it.each(['dependencies', 'peerDependencies', 'optionalDependencies'])(
		'rejects an engine with %s',
		(field) => {
			expect(dependencyViolations({ [field]: { 'left-pad': '^1.3.0' } }, {})).toEqual([
				'engine must have no runtime dependencies, but depends on left-pad.',
			]);
		},
	);

	it('rejects an engine that bundles a dependency', () => {
		expect(dependencyViolations({ bundleDependencies: ['left-pad'] }, {})).toHaveLength(1);
		expect(dependencyViolations({ bundledDependencies: ['left-pad'] }, {})).toHaveLength(1);
	});

	it('ignores a bundle flag, which bundles only what dependencies already lists', () => {
		expect(dependencyViolations({ bundleDependencies: true }, {})).toEqual([]);
	});

	it('rejects a verifier dependency off the allowlist', () => {
		expect(
			dependencyViolations(
				{},
				{
					dependencies: { '@noble/hashes': '^2.0.0' },
					peerDependencies: { tweetnacl: '^1.0.3' },
				},
			),
		).toEqual([
			'verifier may depend only on @noble/curves, @noble/hashes, @polledanswer/engine, but depends on tweetnacl.',
		]);
	});
});
