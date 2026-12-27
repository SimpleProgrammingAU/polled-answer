// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/** The parts of a `package.json` that bring in code at runtime. */
export interface Manifest {
	/** What the package needs at runtime, by name. */
	readonly dependencies?: Readonly<Record<string, string>>;
	/** What the package expects its user to install, by name. */
	readonly peerDependencies?: Readonly<Record<string, string>>;
	/** What the package uses at runtime when it's installed, by name. */
	readonly optionalDependencies?: Readonly<Record<string, string>>;
	/** What the package ships inside itself: a list of names, or `true` for everything in `dependencies`. */
	readonly bundleDependencies?: readonly string[] | boolean;
	/** The other spelling of `bundleDependencies`, which npm also reads. */
	readonly bundledDependencies?: readonly string[] | boolean;
}

/** The packages that may depend at runtime only on what's listed for them, each by its folder in `packages`. */
export const limitedPackages = ['schemas', 'engine', 'verifier'] as const;

/** One of the packages that may depend at runtime only on what's listed for it, by its folder in `packages`. */
export type LimitedPackage = (typeof limitedPackages)[number];

/** One of the packages whose runtime dependencies are checked: a limited one, or the API. */
export type CheckedPackage = LimitedPackage | 'api';

/**
What each limited package may depend on at runtime. The schemas package depends on nothing, so the
engine, which depends only on it, brings in no one else's code. The verifier trusts only the audited
cryptography libraries and those two packages (ADR 0015).
*/
export const allowlists: Readonly<Record<LimitedPackage, ReadonlySet<string>>> = {
	schemas: new Set(),
	engine: new Set(['@polledanswer/schemas']),
	verifier: new Set([
		'@noble/curves',
		'@noble/hashes',
		'@polledanswer/engine',
		'@polledanswer/schemas',
	]),
};

/**
The packages that nobody but the maintainer may run for other people (ADR 0019). Anyone can deploy
the API, so it can't depend on them. The limited packages can't either, since `allowlists` leaves
them out.
*/
export const sourceAvailablePackages: ReadonlySet<string> = new Set([
	'@polledanswer/design-system',
	'@polledanswer/website',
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

// Each dependency a manifest names with a specifier, which says where it comes from, as in
// `['@polledanswer/schemas', 'workspace:*']`. A bundle list names no specifiers.
function specified(manifest: Manifest): [string, string][] {
	const lists = [manifest.dependencies, manifest.peerDependencies, manifest.optionalDependencies];
	return lists.flatMap((list) => Object.entries(list ?? {}));
}

// The repository's own packages, which a limited package takes from the workspace, never from a
// registry, where anyone could publish a package with the same name.
const workspaceScope = '@polledanswer/';

// The rule a package breaks, as in `engine may depend only on @polledanswer/schemas`.
function rule(name: LimitedPackage, allowed: ReadonlySet<string>): string {
	return allowed.size === 0
		? `${name} must have no runtime dependencies`
		: `${name} may depend only on ${[...allowed].join(', ')}`;
}

/**
Checks the dependency rules: each limited package depends at runtime only on what `allowlists`
gives it, and takes the repository's own packages from the workspace, with a `workspace:` specifier,
and the API depends on nothing that another operator couldn't run.
@param manifestOf - Reads a checked package's `package.json`.
@returns A message for each dependency that breaks a rule, or none.
@example
```ts
dependencyViolations((name) => (name === 'engine' ? { dependencies: { lodash: '^4.17.21' } } : {})); // ['engine may depend only on @polledanswer/schemas, but depends on lodash.']
```
*/
export function dependencyViolations(manifestOf: (name: CheckedPackage) => Manifest): string[] {
	const limited = limitedPackages.flatMap((name) => {
		const allowed = allowlists[name];
		const manifest = manifestOf(name);
		const offList = [...runtimeDependencies(manifest)]
			.filter((dependency) => !allowed.has(dependency))
			.map((dependency) => `${rule(name, allowed)}, but depends on ${dependency}.`);
		const unlinked = specified(manifest)
			.filter(
				([dependency, specifier]) =>
					dependency.startsWith(workspaceScope) && !specifier.startsWith('workspace:'),
			)
			.map(
				([dependency, specifier]) =>
					`${name} must take ${dependency} from the workspace, with a workspace: specifier, but asks for ${specifier}.`,
			);
		return [...offList, ...unlinked];
	});
	const sourceAvailable = [...runtimeDependencies(manifestOf('api'))]
		.filter((dependency) => sourceAvailablePackages.has(dependency))
		.map(
			(dependency) =>
				`api can't depend on ${dependency}, which only the maintainer may run for other people.`,
		);
	return [...limited, ...sourceAvailable];
}
