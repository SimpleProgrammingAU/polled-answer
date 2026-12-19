// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { trustedProxiesFrom } from './trusted-proxies.ts';

describe('trustedProxiesFrom', () => {
	it.each([
		['unset', {}],
		['blank', { TRUSTED_PROXIES: ' ' }],
	])('trusts no proxy when it is %s', (_, environment) => {
		expect(trustedProxiesFrom(environment)).toBe(false);
	});

	it.each([
		['127.0.0.1', ['127.0.0.1']],
		[' 172.18.0.0/16 , ::1 ', ['172.18.0.0/16', '::1']],
		['fd00::/8', ['fd00::/8']],
		['2001:db8::1/128,10.0.0.0/1', ['2001:db8::1/128', '10.0.0.0/1']],
		['::ffff:10.0.0.0/104', ['::ffff:10.0.0.0/104']],
		['::ffff:0:0/97', ['::ffff:0:0/97']],
		['2000::/3', ['2000::/3']],
	])('trusts each address and range in %s', (value, trusted) => {
		expect(trustedProxiesFrom({ TRUSTED_PROXIES: value })).toStrictEqual(trusted);
	});

	it.each([
		['true', 'true'],
		['nginx', 'nginx'],
		['1', '1'],
		['127.0.0.1,', ''],
		['127.0.0.1 ::1', '127.0.0.1 ::1'],
		['0.0.0.0/0', '0.0.0.0/0'],
		['::/0', '::/0'],
		['::ffff:0:0/96', '::ffff:0:0/96'],
		['::/1', '::/1'],
		['::/80', '::/80'],
		['10.0.0.0/33', '10.0.0.0/33'],
		['fd00::/129', 'fd00::/129'],
		['10.0.0.0/', '10.0.0.0/'],
		['10.0.0.0/8/8', '10.0.0.0/8/8'],
		['10.0.0.0/255.0.0.0', '10.0.0.0/255.0.0.0'],
	])('refuses TRUSTED_PROXIES=%s', (value, wrong) => {
		expect(() => trustedProxiesFrom({ TRUSTED_PROXIES: value })).toThrow(
			`separated by commas, and "${wrong}" is neither.`,
		);
	});
});
