// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A line of measurements that the measurement page posts to the server that serves it, made safe to print in the server's terminal (vite.config.ts). Anyone on the network can post one.

/** The most of a posted line that's kept, in UTF-16 code units. */
export const longestLine = 2000;

// Characters that could move the terminal's cursor, change what it shows, end the line, or reorder
// what follows: control characters, which hold escape sequences and line breaks, format characters,
// which hold the bidirectional overrides, and the line and paragraph separators.
const unprintable = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gv;

/**
Makes a posted line safe to print in a terminal.
@param text - The line as posted, or as much of it as has arrived.
@returns The line, with a space for each character that could move the terminal's cursor or change what it shows, cut at {@link longestLine} code units.
*/
export function printableLine(text: string): string {
	return text.replaceAll(unprintable, ' ').slice(0, longestLine);
}
