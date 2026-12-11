---
status: accepted
---

# A trace writes a count's numbers as decimal strings

A trace writes every number that a count works out from the ballots as a decimal string: totals of every kind, Borda and Copeland scores included, votes, quotas, head-to-head counts, margins, numbers of ballots, exhausted votes and votes lost to rounding. The string has no leading zeros and no `+`, puts `-` before a negative number, and writes zero as `0`. A fraction, such as a transfer value, is one string: its numerator and denominator in lowest terms, each written that way, joined by `/`, as in `3/8`, with any `-` on the numerator. Round numbers, and numbers of options or seats, stay JSON integers. Score's totals can pass JavaScript's safe integer range, which ADR 0006 keeps every number in a record within, unless it's a string, and the engine counts in BigInt (ADR 0003), which `JSON.stringify` can't write.

## Considered Options

- **A decimal string only beyond the safe range**: rejected. Every reader would handle two types in one field, and a reader that handled only numbers would pass every test whose totals stay below 2^53.
- **A fraction as two strings, its numerator and its denominator**: rejected. The API conventions write a fraction as one string, in the format its schema gives, and allow no tuples.
- **Refusing to freeze a poll whose totals could pass the safe range**: rejected. It would narrow Score's `scale` only to protect the trace, which Score's spec version 1 chose not to do.

## Consequences

Every reader of a trace parses these strings, as a verifier in any language can. A published trace schema version never changes, so trace schema v1 writes its numbers this way for good.
