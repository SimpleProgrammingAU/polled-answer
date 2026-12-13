// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A line of measurements that the measurement page posts to the server that serves it, which the server prints in its terminal (vite.config.ts): whether the page posted it, and the line made safe to print. Anyone on the network can post one, and so can any other page open in a browser on the machine or the network.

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

/**
Says whether a line was posted by the measurement page, rather than by another page open in a
browser. A browser names the page a POST comes from in its `Origin` header, which must then be the
server's own, as its `Host` header names it. A POST with no `Origin` didn't come from a browser's
page, and whatever sent it can reach the server anyway.
@param origin - The request's `Origin` header, if it has one.
@param host - The request's `Host` header, if it has one.
@returns Whether the line is the page's, to print.
*/
export function isFromPage(origin: string | undefined, host: string | undefined): boolean {
	return origin === undefined || (host !== undefined && origin === `http://${host}`);
}
