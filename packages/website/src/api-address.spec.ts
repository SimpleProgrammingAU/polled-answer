// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { expect, it } from 'vitest';

import { apiAddress } from './api-address.ts';

it("is the public API's, unless a build is given another", () => {
	expect(apiAddress()).toBe('https://api.polledanswer.com');
	expect(apiAddress('http://localhost:3000')).toBe('http://localhost:3000');
});
