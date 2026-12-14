# Copyright 2026 Sam Janda
# SPDX-License-Identifier: Apache-2.0

# Counts polls with ConcreteSTV under its rules FederalPost2021, for the cross-checks
# (docs/methods/cross-checks.md). Each line of stdin is a poll, as a .stv file's JSON on one line,
# and each line of stdout is its transcript's JSON, in the same order, or `!` and what ConcreteSTV
# wrote to stderr when it couldn't count the poll.

set -eu
work=$(mktemp -d)
split --lines=1 --suffix-length=6 --numeric-suffixes --additional-suffix=.stv - "$work/"
for poll in "$work"/*.stv; do
	[ -e "$poll" ] || continue
	if concrete_stv FederalPost2021 "$poll" --transcript "$poll.transcript" 2>"$poll.error"; then
		tr -d '\n\r' <"$poll.transcript"
	else
		printf '!'
		tr '\n\r' '  ' <"$poll.error"
	fi
	printf '\n'
done
