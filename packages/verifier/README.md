# @polledanswer/verifier

Checks a poll's result and its integrity evidence (receipts, inclusion proofs and consistency proofs) using only the data the poll's audience can see, and recomputes the result with the engine.

It arrives in phase 6 of the [roadmap](../../docs/roadmap.md).

## Rules

The verifier follows the engine's rules on the clock, randomness, the locale and running anywhere (see [its README](../engine/README.md#rules)), and one of its own:

- **Audited dependencies only.** `pnpm check:dependencies` fails if the verifier depends on anything other than `@noble/hashes`, `@noble/curves`, `@polledanswer/engine` and `@polledanswer/schemas`. The noble libraries are audited cryptography, the schemas package has no dependencies, and the engine has none but the schemas package, so the verifier trusts nothing else. It takes the engine and the schemas package from the workspace, with a `workspace:` specifier, never from a registry.
