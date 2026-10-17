// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/** The parts of a `package.json` that bring in code at runtime. */
export interface Manifest {
	readonly dependencies?: Readonly<Record<string, string>>;
	readonly peerDependencies?: Readonly<Record<string, string>>;
	readonly optionalDependencies?: Readonly<Record<string, string>>;
	readonly bundleDependencies?: readonly string[] | boolean;
	readonly bundledDependencies?: readonly string[] | boolean;
}

/** The audited cryptography libraries, and the engine, which has no dependencies of its own. */
export const verifierAllowlist: ReadonlySet<string> = new Set([
	'@noble/curves',
	'@noble/hashes',
	'@polledanswer/engine',
]);

// A bundle list names what to bundle. `true` bundles everything in `dependencies`, which is counted
// anyway.
function bundled(list: readonly string[] | boolean | undefined): readonly string[] {
	return typeof list === 'object' ? list : [];
}

function runtimeDependencies(manifest: Manifest): Set<string> {
	const lists = [
		Object.keys(manifest.dependencies ?? {}),
		Object.keys(manifest.peerDependencies ?? {}),
		Object.keys(manifest.optionalDependencies ?? {}),
		bundled(manifest.bundleDependencies),
		bundled(manifest.bundledDependencies),
	];
	return new Set(lists.flat());
}

/**
Checks the dependency rules: the engine has no runtime dependencies, and the verifier has only
those on `verifierAllowlist`.
@param engine - The engine's `package.json`.
@param verifier - The verifier's `package.json`.
@returns A message for each dependency that breaks a rule, or none.
*/
export function dependencyViolations(engine: Manifest, verifier: Manifest): string[] {
	const allowed = [...verifierAllowlist].join(', ');
	return [
		...[...runtimeDependencies(engine)].map(
			(name) => `engine must have no runtime dependencies, but depends on ${name}.`,
		),
		...[...runtimeDependencies(verifier)]
			.filter((name) => !verifierAllowlist.has(name))
			.map((name) => `verifier may depend only on ${allowed}, but depends on ${name}.`),
	];
}
