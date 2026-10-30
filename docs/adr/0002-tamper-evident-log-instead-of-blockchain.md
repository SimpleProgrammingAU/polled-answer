---
status: accepted
---

# Tamper-evident log instead of a blockchain

The original plan was a Web3 application, but every blockchain option charged a fee per write. Instead, a single operator keeps a tamper-evident record: a Merkle log per poll, voter receipts with inclusion proofs, and signed checkpoints with consistency proofs, each anchored to at least two independent timestamp providers (OpenTimestamps and an RFC 3161 timestamp authority). We give up decentralised storage. Decentralised trust in the count returns in the verifiable secret ballot phase, split across guardians. No part of the platform charges fees per ballot or per poll, everything is self-hosted except the items listed below, and anything run by volunteers or donations is optional: the platform works without it.

## Considered Options

- **Public blockchain**: rejected because of gas fees on every write.
- **Ethereum keys + EAS off-chain attestations + self-hosted IPFS with volunteer nodes**: rejected as the storage design. It still needs a server, so it doesn't remove running costs. IPFS guarantees neither ordering nor persistence, so a Merkle log would still be needed. Permanent public storage of signed ballots conflicts with secret polls and with the right to erasure. Voter-held keys and volunteer mirrors are evaluated separately.

## Consequences

These can't be self-hosted:

- **Domain name**: annual registrar fee.
- **TLS certificates**: Let's Encrypt, free.
- **Bitcoin anchoring**: public OpenTimestamps calendars are free but donation-funded; self-hosting a calendar means paying one Bitcoin transaction fee per batch.
- **RFC 3161 timestamps**: third-party by design (currently free from commercial certificate authorities).
- **Witnesses and drand randomness**: third-party by design, free, optional.
- **Outbound email**: can be self-hosted in theory, but mail from home connections is usually blocked or flagged as spam, so it would need a relay. Alternatively, the platform sends no email and organisers distribute links themselves.
- **Certification audits and penetration tests**: paid and periodic.
