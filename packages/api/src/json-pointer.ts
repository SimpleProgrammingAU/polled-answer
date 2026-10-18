// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// JSON Pointer reference tokens (RFC 6901), for error details and for `$ref`s.

/** Escapes one reference token. */
export function escapeToken(name: string): string {
	return name.replaceAll('~', '~0').replaceAll('/', '~1');
}

/** Reads one escaped reference token back. */
export function unescapeToken(token: string): string {
	return token.replaceAll('~1', '/').replaceAll('~0', '~');
}
