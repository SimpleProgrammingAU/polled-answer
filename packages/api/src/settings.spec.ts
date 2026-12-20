// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { settingsFrom } from './settings.ts';

describe('settingsFrom', () => {
	it('has a default for every setting', () => {
		expect(settingsFrom({})).toStrictEqual({ port: 3000, trustProxy: false });
	});

	it('reads each setting', () => {
		const environment = { PORT: '8080', TRUSTED_PROXIES: '10.213.77.0/24' };
		expect(settingsFrom(environment)).toStrictEqual({
			port: 8080,
			trustProxy: ['10.213.77.0/24'],
		});
	});

	it.each([{ PORT: 'http' }, { TRUSTED_PROXIES: 'nginx' }])('refuses %o', (environment) => {
		expect(() => settingsFrom(environment)).toThrow(RangeError);
	});
});
