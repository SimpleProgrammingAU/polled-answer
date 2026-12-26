// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// JSON Pointer reference tokens (RFC 6901), for error details and for `$ref`s.

/**
Escapes one reference token, so that a name holding `~` or `/` can sit in a pointer.
@param name - The property name, as it is.
@returns The token, with `~` as `~0` and `/` as `~1`.
@example
```ts
escapeToken('a/b~c'); // 'a~1b~0c'
```
@since 0.1.0
*/
export function escapeToken(name: string): string {
	return name.replaceAll('~', '~0').replaceAll('/', '~1');
}

/**
Reads one escaped reference token back.
@param token - The token, as it appears in a pointer.
@returns The property name it stands for.
@example
```ts
unescapeToken('a~1b~0c'); // 'a/b~c'
```
@since 0.1.0
*/
export function unescapeToken(token: string): string {
	return token.replaceAll('~1', '/').replaceAll('~0', '~');
}
