// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { describe, expect, it } from 'vitest';

import { keepText, keptText } from './storage.ts';

function refuseStorage(): never {
	throw new Error('The operation is insecure.');
}

describe('text in the browser', () => {
	it('is kept until it is replaced or removed', () => {
		const kept = new Map<string, string>();
		const storage = {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, text: string) => {
				kept.set(key, text);
			},
			removeItem: (key: string) => {
				kept.delete(key);
			},
		};
		expect(keptText('colour', () => storage)).toBeNull();
		keepText('colour', 'blue', () => storage);
		keepText('colour', 'green', () => storage);
		expect(keptText('colour', () => storage)).toBe('green');
		keepText('colour', undefined, () => storage);
		expect(kept.size).toBe(0);
	});

	it('is gone without when the browser refuses its storage', () => {
		expect(() => {
			keepText('colour', 'blue', refuseStorage);
		}).not.toThrow();
		expect(keptText('colour', refuseStorage)).toBeNull();
	});
});
