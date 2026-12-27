// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { dependencyViolations, type CheckedPackage, type Manifest } from './dependencies.ts';

// Reads these manifests, and an empty one for each checked package they leave out.
function reading(
	manifests: Partial<Record<CheckedPackage, Manifest>>,
): (name: CheckedPackage) => Manifest {
	return (name) => manifests[name] ?? {};
}

describe('dependencyViolations', () => {
	it('accepts each package with only the dependencies its allowlist names', () => {
		const manifests = reading({
			engine: { dependencies: { '@polledanswer/schemas': 'workspace:*' } },
			verifier: {
				dependencies: {
					'@noble/curves': '^2.0.0',
					'@noble/hashes': '^2.0.0',
					'@polledanswer/engine': 'workspace:*',
					'@polledanswer/schemas': 'workspace:*',
				},
			},
		});
		expect(dependencyViolations(manifests)).toEqual([]);
	});

	it.each(['dependencies', 'peerDependencies', 'optionalDependencies'])(
		'rejects an engine with anything else in %s',
		(field) => {
			const manifests = reading({ engine: { [field]: { 'left-pad': '^1.3.0' } } });
			expect(dependencyViolations(manifests)).toEqual([
				'engine may depend only on @polledanswer/schemas, but depends on left-pad.',
			]);
		},
	);

	it('rejects a schemas package with any runtime dependency', () => {
		const manifests = reading({ schemas: { dependencies: { typebox: '^1.3.37' } } });
		expect(dependencyViolations(manifests)).toEqual([
			'schemas must have no runtime dependencies, but depends on typebox.',
		]);
	});

	it('rejects a package that bundles a dependency', () => {
		const engine = reading({ engine: { bundleDependencies: ['left-pad'] } });
		expect(dependencyViolations(engine)).toHaveLength(1);
		const schemas = reading({ schemas: { bundledDependencies: ['left-pad'] } });
		expect(dependencyViolations(schemas)).toHaveLength(1);
	});

	it('ignores a bundle flag, which bundles only what dependencies already lists', () => {
		const manifests = reading({ engine: { bundleDependencies: true } });
		expect(dependencyViolations(manifests)).toEqual([]);
	});

	it.each([
		['engine', '@polledanswer/schemas', '^0.0.0'],
		['engine', '@polledanswer/schemas', 'npm:left-pad@^1.3.0'],
		['verifier', '@polledanswer/engine', '0.1.0'],
	] as const)(
		'rejects a %s that takes %s from anywhere but the workspace, as %s',
		(name, dependency, specifier) => {
			const manifests = reading({ [name]: { dependencies: { [dependency]: specifier } } });
			expect(dependencyViolations(manifests)).toEqual([
				`${name} must take ${dependency} from the workspace, with a workspace: specifier, but asks for ${specifier}.`,
			]);
		},
	);

	it.each(['@polledanswer/design-system', '@polledanswer/website'])(
		'rejects an API that depends on %s, which other operators may not run',
		(dependency) => {
			const manifests = reading({
				api: { dependencies: { [dependency]: 'workspace:*', fastify: '^5.8.5' } },
			});
			expect(dependencyViolations(manifests)).toEqual([
				`api can't depend on ${dependency}, which only the maintainer may run for other people.`,
			]);
		},
	);

	it('rejects a verifier dependency off the allowlist', () => {
		const manifests = reading({
			verifier: {
				dependencies: { '@noble/hashes': '^2.0.0' },
				peerDependencies: { tweetnacl: '^1.0.3' },
			},
		});
		expect(dependencyViolations(manifests)).toEqual([
			'verifier may depend only on @noble/curves, @noble/hashes, @polledanswer/engine, @polledanswer/schemas, but depends on tweetnacl.',
		]);
	});
});
