---
status: accepted
---

# Canonical JSON records, not EAS attestations

Every record that is hashed or signed (the frozen poll config, the committed credential set, ballots, receipts, checkpoints, incident records and audit bundles) is JSON canonicalised with RFC 8785 and hashed with SHA-256. The log uses RFC 6962 hashing, checkpoints are C2SP signed notes, and the operator signs with Ed25519. Voter signatures keep their native formats (a WebAuthn assertion for a passkey, EIP-712 for a wallet) inside the record. Numbers in records are integers within JavaScript's safe range or strings, so canonicalisation never handles a float (ADR 0003).

## Considered Options

- **EAS off-chain attestations**: Ethereum-native and a natural fit for wallet credentials, but they don't match passkeys, the default credential, and are less familiar to auditors. An EAS export can be added later.
- **Deterministic CBOR with COSE signatures**: standard and compact, but not human-readable, and the education side needs to show the exact bytes being hashed.

## Consequences

Changing the format later would break verification of every log already published.
