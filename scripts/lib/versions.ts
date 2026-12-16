// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/** A version's major, minor and patch numbers. */
export type Version = readonly [number, number, number];

/**
What stands for the next package release, before it has a version: a changelog's `## Unreleased`
section, and `@since Unreleased` on what it will add (CONTRIBUTING.md, "Versions").
*/
export const unreleased = 'Unreleased';

// `X.Y.Z`, each number without leading zeros, as semver writes it.
const exact = /^(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)$/v;

// `X.Y.Z`, then any prerelease or build suffix, which is ignored.
const release = /^(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)(?:[\-+]\S*)?$/v;

function parse(text: string, pattern: RegExp): Version | undefined {
	const groups = pattern.exec(text)?.groups;
	return groups && [Number(groups.major), Number(groups.minor), Number(groups.patch)];
}

/**
Reads a version written `X.Y.Z`, as `@since` and a changelog's headings take it.
@param text - The version, such as `1.2.0`.
@returns Its numbers, or nothing when it isn't written `X.Y.Z`, such as `1.2`, `v1.2.0`, `01.2.0` or
`1.2.0-beta.1`.
@example
```ts
exactVersion('1.2.0'); // [1, 2, 0]
```
*/
export function exactVersion(text: string): Version | undefined {
	return parse(text, exact);
}

/**
Reads a package's version, ignoring any prerelease or build suffix, so `1.2.0-beta.1` reads as
1.2.0.
@param text - The version in the package's package.json.
@returns Its numbers, or nothing when it doesn't start `X.Y.Z`.
@example
```ts
releaseVersion('1.2.0-beta.1'); // [1, 2, 0]
```
*/
export function releaseVersion(text: string): Version | undefined {
	return parse(text, release);
}

// The version of a package that has never been released (docs/versioning.md, "Version numbers").
const neverReleased: Version = [0, 0, 0];

/**
Says whether a package at a version has ever been released, which one at 0.0.0 hasn't
(docs/versioning.md, "Version numbers").
@param version - The package's version.
@returns Whether it's newer than 0.0.0.
@example
```ts
const isOut = isReleased([0, 1, 0]); // true
```
*/
export function isReleased(version: Version): boolean {
	return compareVersions(version, neverReleased) > 0;
}

/**
Compares two versions.
@param a - One version.
@param b - The other.
@returns Negative when `a` is older, positive when it's newer, and 0 when they're the same.
@example
```ts
compareVersions([1, 2, 0], [1, 10, 0]); // -8
```
*/
export function compareVersions(a: Version, b: Version): number {
	return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
