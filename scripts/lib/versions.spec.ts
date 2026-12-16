// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { compareVersions, exactVersion, isReleased, releaseVersion } from './versions.ts';

describe('exactVersion', () => {
	it.each([
		['0.0.0', [0, 0, 0]],
		['1.2.3', [1, 2, 3]],
		['10.20.30', [10, 20, 30]],
	])('reads %s', (text, version) => {
		expect(exactVersion(text)).toEqual(version);
	});

	it.each([
		'1.2',
		'1.2.3.4',
		'v1.2.3',
		'01.2.3',
		'1.02.3',
		'1.2.03',
		'1.2.3-beta.1',
		'1.2.3+build',
		'',
	])('rejects %j', (text) => {
		expect(exactVersion(text)).toBeUndefined();
	});
});

describe('releaseVersion', () => {
	it.each([
		['1.2.3', [1, 2, 3]],
		['1.2.3-rc.1', [1, 2, 3]],
		['1.2.3+build.5', [1, 2, 3]],
	])('reads %s', (text, version) => {
		expect(releaseVersion(text)).toEqual(version);
	});

	it.each(['1.2', 'latest', '1.2.3.4', 'v1.2.3', '01.2.3', ''])('rejects %j', (text) => {
		expect(releaseVersion(text)).toBeUndefined();
	});
});

describe('isReleased', () => {
	it('tells a package that has been released from one at 0.0.0', () => {
		expect(isReleased([0, 0, 1])).toBe(true);
		expect(isReleased([0, 0, 0])).toBe(false);
	});
});

describe('compareVersions', () => {
	it.each([
		[
			[2, 0, 0],
			[1, 9, 9],
		],
		[
			[1, 10, 0],
			[1, 9, 0],
		],
		[
			[1, 0, 10],
			[1, 0, 9],
		],
	] as const)('puts %j after %j', (newer, older) => {
		expect(compareVersions(newer, older)).toBeGreaterThan(0);
		expect(compareVersions(older, newer)).toBeLessThan(0);
	});

	it('finds a version the same as itself', () => {
		expect(compareVersions([1, 2, 3], [1, 2, 3])).toBe(0);
	});
});
