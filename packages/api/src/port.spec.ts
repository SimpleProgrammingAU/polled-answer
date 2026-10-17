// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { portFrom } from './port.ts';

describe('portFrom', () => {
	it.each([
		['unset', undefined, 3000],
		['empty', '', 3000],
		['blank', '  ', 3000],
		['a port', '8080', 8080],
		['a port with spaces around it', ' 8080 ', 8080],
		['0, for any free port', '0', 0],
		['the highest port', '65535', 65_535],
	])('reads PORT when it is %s', (_, value, port) => {
		expect(portFrom({ PORT: value })).toBe(port);
	});

	it.each(['http', '-1', '1.5', '3e3', '65536'])('refuses PORT=%s', (value) => {
		expect(() => portFrom({ PORT: value })).toThrow(RangeError);
	});
});
