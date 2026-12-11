// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { dependencyViolations } from './dependencies.ts';

// Each limited package without dependencies, for a case to change one of.
const none = { schemas: {}, engine: {}, verifier: {} };

describe('dependencyViolations', () => {
	it('accepts each package with only the dependencies its allowlist names', () => {
		expect(
			dependencyViolations({
				schemas: {},
				engine: { dependencies: { '@polledanswer/schemas': 'workspace:*' } },
				verifier: {
					dependencies: {
						'@noble/curves': '^2.0.0',
						'@noble/hashes': '^2.0.0',
						'@polledanswer/engine': 'workspace:*',
						'@polledanswer/schemas': 'workspace:*',
					},
				},
			}),
		).toEqual([]);
	});

	it.each(['dependencies', 'peerDependencies', 'optionalDependencies'])(
		'rejects an engine with anything else in %s',
		(field) => {
			expect(
				dependencyViolations({ ...none, engine: { [field]: { 'left-pad': '^1.3.0' } } }),
			).toEqual([
				'engine may depend only on @polledanswer/schemas, but depends on left-pad.',
			]);
		},
	);

	it('rejects a schemas package with any runtime dependency', () => {
		expect(
			dependencyViolations({ ...none, schemas: { dependencies: { typebox: '^1.3.37' } } }),
		).toEqual(['schemas must have no runtime dependencies, but depends on typebox.']);
	});

	it('rejects a package that bundles a dependency', () => {
		expect(
			dependencyViolations({ ...none, engine: { bundleDependencies: ['left-pad'] } }),
		).toHaveLength(1);
		expect(
			dependencyViolations({ ...none, schemas: { bundledDependencies: ['left-pad'] } }),
		).toHaveLength(1);
	});

	it('ignores a bundle flag, which bundles only what dependencies already lists', () => {
		expect(dependencyViolations({ ...none, engine: { bundleDependencies: true } })).toEqual([]);
	});

	it('rejects a verifier dependency off the allowlist', () => {
		expect(
			dependencyViolations({
				...none,
				verifier: {
					dependencies: { '@noble/hashes': '^2.0.0' },
					peerDependencies: { tweetnacl: '^1.0.3' },
				},
			}),
		).toEqual([
			'verifier may depend only on @noble/curves, @noble/hashes, @polledanswer/engine, @polledanswer/schemas, but depends on tweetnacl.',
		]);
	});
});
