# Polled Answer: Development Roadmap

_Revised 2026-10-17 after a design review. Decisions are recorded in [`docs/adr/`](adr/) and terms in [`GLOSSARY.md`](../GLOSSARY.md), whose vocabulary this document uses._

## 1. What we're building

One engine behind two products:

1. **An education platform** that shows how different voting methods count ballots, and how a result can be verified.
2. **A polling service** where organisations run polls whose results their audience can recount and verify.

Both rest on a **tally engine** that counts ballots under many voting methods and explains every step it takes. The website will be `polledanswer.com` and the API `api.polledanswer.com`.

Opinion-poll research (sampling, weighting, margins of error) is out of scope.

## 2. Goals and constraints

- **Certification.** Design the protocol to the Swiss e-voting requirements, and pursue organisational certification (ISO/IEC 27001 or SOC 2) first. US VVSG certification describes a different product. ([ADR 0001](adr/0001-design-to-swiss-e-voting-certify-organisationally-first.md))
- **Integrity without a blockchain.** A single operator keeps a tamper-evident log. Trust in the count is split across guardians in phase 7. ([ADR 0002](adr/0002-tamper-evident-log-instead-of-blockchain.md))
- **No usage-based fees.** Nothing is charged per ballot or per poll. Everything is self-hosted except what ADR 0002 lists, and anything run by volunteers or donations is optional.
- **Anyone can deploy it.** The repository alone is enough to run Polled Answer. Server-specific configuration lives elsewhere. ([ADR 0005](adr/0005-standalone-with-spau-as-first-integrator.md))
- **Open source on publication.** Apache-2.0 headers from day one, and the repository is published on GitHub once the education API is live (phase 4), before any real ballot is cast.

## 3. Guiding principles

- **The tally engine is pure, deterministic and exact.** Same ballots and same rules give the same result on any machine. There is no clock, no randomness except a seed passed in, no locale-dependent comparison, and no floating point. ([ADR 0003](adr/0003-exact-arithmetic-in-counting.md))
- **Ballot type is separate from voting method.** One ranked ballot set can be counted by instant-runoff, Borda or Schulze, which powers the most useful teaching feature: _same ballots, different winners_.
- **Every tally explains itself** with a structured, versioned trace.
- **Rules freeze when a poll leaves Draft.** Changing the voting method after seeing ballots is manipulation.
- **Anyone in a poll's audience can recompute its result** from the poll's data and the open-source engine.
- **No receipt until the ballot is durable on a second device.** ([ADR 0004](adr/0004-no-receipt-until-ballot-is-durable.md))
- **API-first.** JSON Schema is the source of truth, and the OpenAPI contract is generated from it.

## 4. Integrity levels, as a teaching framework

These are not per-poll settings. They describe what the platform guarantees as each phase lands.

| Level                 | Guarantees                                                                                                                          | Arrives in |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Trusted               | The server counts correctly, and results are reproducible from the export                                                           | Phase 5    |
| Tamper-evident        | Merkle log, receipts, signed checkpoints and anchors. **Every poll**, once this phase ships                                         | Phase 6    |
| End-to-end verifiable | Encrypted ballots: the operator can't see individual votes, yet anyone can verify the count. **A per-poll option for secret polls** | Phase 7    |

## 5. Phases

```mermaid
graph LR
  P1[1 Foundations] --> P3[3 Tally engine]
  P2[2 Method planning] --> P3
  P3 --> P4[4 Education API]
  P4 --> P5[5 Polling API]
  P5 --> P6[6 Integrity layer]
  P6 --> P7[7 Verifiable secret ballot]
  P6 --> P8[8 Hardening and certification]
```

Phases 1 and 2 can run in parallel: method planning produces documents, not code.

---

### Phase 1: Foundations

**Goal:** set up the repository and record what everything else builds on.

- **Threat model.** Adversaries, what each one wants, and which phase mitigates it (starting from [§7](#7-threat-coverage)).
- **Repository scaffolding.** A private Bitbucket repository with:
    - a pnpm workspace with `engine`, `verifier` and `api` packages;
    - Node 26 and modern modules (ESM) only;
    - TypeScript's strictest settings: `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`;
    - the same ESLint, Prettier and lefthook setup as `simpleprogramming-com-au`;
    - Vitest with fast-check;
    - Apache-2.0 licence headers;
    - CI on Bitbucket Pipelines.
- **Determinism lint rules** for `engine` and `verifier`. `engine` has zero runtime dependencies. `verifier` may use only an allowlist of audited cryptography libraries (`@noble/hashes`, `@noble/curves`).
- **API conventions.** REST under `/v1`, the error format, pagination and idempotency keys. Schemas are written once as JSON Schema with TypeBox, served by Fastify, and the OpenAPI document is generated from them.

**Exit:** CI passes on the skeleton, the lint rules reject a `Date.now()` in `engine`, and the threat model and API conventions are written.

---

### Phase 2: Method planning

**Goal:** decide exactly which voting methods to build, and specify each one before any engine code.

- **Catalogue.** Method families and the voting methods in each, with identifiers (such as `stv-senate`), properties (ballot type, single- or multi-winner, proportional, Condorcet-consistent) and parameters (seats, score range, maximum approvals). It has two levels: each voting method belongs to exactly one family, and a poll names a voting method, never a family.
- **Spec template.** Each **family page** explains the shared idea, for teaching. Each **method spec** is complete on its own, never written as differences from its family. It covers:
    - the ballot type and parameters;
    - the exact counting rules, citing official rules where they exist;
    - ballot validity rules;
    - which voting criteria it passes and fails, with sources;
    - worked examples;
    - its golden datasets.
- **Tie-break framework.** How random tie-breaks are resolved from a seed committed before the poll opens, with drand as an optional extra, and how each method declares its tie-break points.
- **Golden datasets.** Each source located and its terms of use checked: Burlington 2009, the Alaska 2022 special election, the AEC's Senate formal-preference data and PrefLib.
- **Specs, in build order:**
    - **1a.** Plurality, Approval, Score.
    - **1b.** Instant-runoff, Condorcet (Schulze, Ranked Pairs, Copeland), Borda.
    - **1c.** STV under the Australian Senate's counting rules.
    - **1d (specified later).** Other STV methods such as Meek, plus STAR, Majority Judgment, two-round runoff, party-list (D'Hondt, Sainte-Laguë, largest remainder), Block and Proportional Approval.

    The phase confirms or changes this order.

**Exit:** specs for 1a–1c approved.

---

### Phase 3: Tally engine

**Goal:** implement the approved specs as a pure library.

- **Ballot types:**

    | Ballot type   | Shape            | Parameters                                                  |
    | ------------- | ---------------- | ----------------------------------------------------------- |
    | Single choice | one option       | —                                                           |
    | Multi-choice  | a set of options | minimum and maximum selections                              |
    | Ranked        | an ordered list  | full or optional preferences, equal rankings allowed or not |
    | Scored        | option → number  | scale                                                       |
    | Graded        | option → grade   | grade labels                                                |

- **Voting methods 1a–1c**, implemented from their specs. 1d trails as its specs are approved.
- **Exact arithmetic:** integers and BigInt fractions only, with rounding only where a method's rules specify it. Identical ballots are grouped before counting.
- **Trace schema v1:** `RoundStarted`, `CountsComputed`, `QuotaComputed`, `CandidateElected`, `CandidateEliminated`, `VotesTransferred`, `TieBroken`, `BallotExhausted` and `ResultDeclared`.
- **Tests:**
    - unit tests per method;
    - property-based tests, such as "ballot order never changes the result" and "a Condorcet method always elects the Condorcet winner when one exists";
    - golden tests against each spec's worked examples and datasets, including the AEC's official distributions of preferences;
    - cross-checks against independent implementations.

**Exit:** 1a–1c pass their golden and property tests and produce traces. The engine counts the largest Senate state dataset in **under 5 minutes** on the production server, and runs in the browser on polls of up to **100,000 ballots**. These targets can be revised.

---

### Phase 4: Education API, and the first deployment

**Goal:** ship the engine as teaching material, and deploy for the first time.

- **Method catalogue** `GET /methods`: families and voting methods, built from the phase 2 specs.
- **Sandbox** `POST /tally`: ballots in, result and trace out, nothing stored.
- **Compare** `POST /compare`: one ballot set counted by several voting methods, side by side.
- **Scenarios** `GET /scenarios`: curated ballot sets that show a phenomenon, such as the spoiler effect, centre squeeze, a Condorcet cycle or a monotonicity failure, plus the golden datasets.
- **Deployment anyone can reproduce:**
    - **For everyone:** the repository's own `compose.yml` (the API and Postgres), a `.env.example` and a deployment guide.
    - **For the production server:**
        - **`utils/docker`:** a fragment that uses the shared `db` with Polled Answer's own database and role, and joins nginx's networks.
        - **`utils/nginx`:** an `api.polledanswer.com` vhost with its own certificate.

        Each change goes in as a migration entry, following those repositories' conventions.
- **Publication on GitHub.** Before publishing:
    - write the README, deployment guide, `LICENSE`, `SECURITY.md` and `CONTRIBUTING.md`;
    - get CI passing on GitHub Actions;
    - scan the full git history for secrets.

**Exit:** the education API is live at `api.polledanswer.com`, and the repository is public.

---

### Phase 5: Polling API

**Goal:** organisations run real, low-stakes polls. At this stage the server is trusted to count correctly.

- **Organisations and organisers.** Polls belong to organisations. Organisers sign in with passkeys, with single-use recovery codes and an optional second passkey.
- **Poll lifecycle** and **poll settings**, as in [§6](#6-poll-model).
- **Electorates, enrolment and credentials:**
    - **Credentials:** invite codes and passkeys.
    - **Enrolment links:** sent by Polled Answer when SMTP is configured, or handed out by the organiser otherwise.
- **Ballots:** validated against the ballot type, with at most one counted per credential, revoting as a per-poll setting, and idempotency keys.
- **Results and export:** the result with its trace, and the poll's data, to its audience.
- **Minimal voter pages** on `polledanswer.com`, built with SvelteKit: enrol and vote. Passkey ceremonies only work in a page on that domain.
- **Integrators:**
    - the operator approves each integrator and issues its key, which can be rotated and revoked;
    - a key acts only in organisations created through it;
    - every action is logged as "integrator X, for user Y, in organisation Z";
    - an integrator never enrols or votes for anyone.
- **`spau-api-polls`:** a thin API on the SPAU platform that holds an integrator key. It checks the `orgs` claim in `X-Spau-Identity` on every request, so SPAU users act only in their own organisations. Built from `spau-api-template`.
- **Storage:** PostgreSQL. Ballot tables are append-only, enforced by database permissions. Migrations run at startup under an advisory lock.

**Exit:** an organisation runs a poll from Draft to Tallied, and a SPAU client does the same through the portal.

---

### Phase 6: Integrity layer

**Goal:** every poll becomes tamper-evident.

- **A Merkle log per poll** (RFC 6962 hashing) holding:
    - the frozen rules;
    - each commitment of the credential set;
    - ballots;
    - every lifecycle entry: extensions, a return to Enrolling, widened disclosures, cancellations and incident records.

    Records are canonical JSON ([ADR 0006](adr/0006-canonical-json-records.md)). Whether to use Tessera or an in-house log is decided by ADR.

- **Receipts** with inclusion proofs, issued only once the ballot is durable on a second device. A spike designs the mechanism; streaming Postgres's write-ahead log to a separate disk is the leading option. ([ADR 0004](adr/0004-no-receipt-until-ballot-is-durable.md))
- **Signed checkpoints** in the C2SP format, with consistency proofs. Publishing a checkpoint publishes turnout (see [§6](#6-poll-model)).
- **Anchors:** at least two independent providers per checkpoint.
    - OpenTimestamps, through the public calendars, with a self-hosted calendar as the fallback;
    - an RFC 3161 timestamp authority, once its terms of use are checked.
- **Volunteer witnesses** (optional) who verify and co-sign checkpoints.
- **Audit endpoints:** checkpoints, inclusion proofs and consistency proofs.
- **Verifier** as a CLI and in the browser, plus voter pages to **check a receipt** and **verify a result**.
- **IPFS mirror:** the audit bundle of each tallied poll whose audience is public, on your own node plus optional volunteers.
- **Integrity explainers** in the education API: step-by-step verification of a receipt, for visualising.
- **Signing key management:** a KMS, a published key history and a rotation procedure.

> **Teaching caveat:** until phase 7, a receipt plus the published ballots lets a voter prove how they voted, which enables vote-buying. Secret polls that need protection against coercion wait for phase 7.

**Exit:** with only the data its audience can see, a third party confirms a ballot's inclusion, confirms the log was never rewritten, and recomputes the result.

---

### Phase 7: Verifiable secret ballot

**Goal:** the operator can't see individual votes, yet anyone can verify the count. This becomes an option on each secret poll.

- **Spike first:** evaluate ElectionGuard, a Helios-style design and a custom build, and record an ADR.
- **Guardians:** the election key is split among guardians (threshold decryption), set up in a key ceremony.
- **Encrypted ballots,** with zero-knowledge proofs that each ballot is well-formed, signed by the voter's credential.
- **Cast-as-intended checks** via the Benaloh challenge.
- **Counting depends on the method:**
    - **homomorphic tallying** for additive methods: Plurality, Approval, Score, Borda, and Condorcet via an encrypted pairwise matrix;
    - a **verifiable mixnet** for sequential methods: instant-runoff and STV.
- **Unlinkable eligibility:** anonymous credentials (RFC 9474 blind signatures) where they're needed.

**Exit:** an independent verifier confirms an encrypted poll's tally without any secret key.

---

### Phase 8: Hardening and certification

Parts can start earlier, such as a security review of the polling API.

- **Security:** an external review and penetration test, a revisit of the threat model, and dependency and supply-chain checks.
- **Organisational certification:** ISO 27001 or SOC 2 readiness, then the audit.
- **Hosting review:** an audit may not accept a home server. The container deployment keeps a move to a data centre cheap.
- **Privacy:** data minimisation and a retention policy. Personal data never enters the log, and recorded polls with a public audience are published permanently.
- **Abuse protection:** for unrestricted electorates.
- **Load testing:** the spike at poll close, and many voters behind one address, such as an AGM on the venue's Wi-Fi.
- **Operations:** observability, plus disaster-recovery drills, including the rule that a restored log may never be shorter than its latest published checkpoint.
- **Developer experience:** published API docs, a client SDK, and a versioning and deprecation policy.

**Exit:** organisational certification achieved.

---

### Later

- 1d voting methods
- Ethereum wallet credentials
- EAS export of records
- Integrators forwarding signed identity assertions for Polled Answer to verify
- The full website
- Certification to the Swiss standard for government elections

## 6. Poll model

- **A poll is one question:** one set of options, one voting method and one result. It belongs to an organisation.
- **Lifecycle:** Draft → Enrolling → Scheduled → Open → Closed → Tallied, or Cancelled.
    - **Draft:** the rules can change. They freeze when the poll leaves Draft, and their hash is published.
    - **Enrolling:** members obtain credentials. Polls with an unrestricted electorate skip this state.
    - **Scheduled:** enrolment is closed and the credential set is committed, so the electorate can be audited. Organisers and the electorate see names and the count; the public sees only the count, and each voter can check they're listed. A signed log entry can return the poll to Enrolling to fix mistakes.
    - **Open:** the electorate is final. The closing time can be extended, never brought forward, by a signed log entry with a reason.
    - **Cancelled:** possible any time before Tallied. It's recorded, never deleted, and a cancelled poll is never tallied.
- **Settings,** frozen with the rules:
    - **Secrecy:** a secret poll (the default) or a recorded poll.
    - **Audience:** the public, or the electorate. Restricted electorates default to the electorate, unrestricted ones to the public.
    - **Public disclosures,** for polls whose audience is the electorate: turnout, the result, the full count with its trace, and the audit verdict with its checkpoints. These can be widened later by a signed log entry, never narrowed. Publishing checkpoints publishes turnout.
    - **Release:** at close (the default), or live. Live results are allowed only in recorded polls and polls with an unrestricted electorate, because live tallies leak votes in secret polls.
    - **Revoting:** off by default. When it's on, a later ballot supersedes the earlier one, and both stay in the log.
- **Credentials:** an invite code (low stakes, and the operator is trusted), a passkey (the default for serious polls), or later an Ethereum wallet. One ballot per credential is counted. One per _person_ depends on the organiser's member list, and can't be guaranteed for an unrestricted electorate.

## 7. Threat coverage

| Threat                                                   | Mitigated in                                                                                       |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| A voter votes twice                                      | 5 (one counted ballot per credential)                                                              |
| Fake identities in an unrestricted electorate            | 5 and 8 partially (rate limits, abuse detection). No technology fully solves this                  |
| The operator adds fake voters                            | 5 (Scheduled audit of the committed credential set) + 6 (commitment in the log)                    |
| Whoever distributes enrolment links uses a member's link | 5 (Polled Answer emails links directly where SMTP is configured). Otherwise a recorded trust point |
| The operator casts ballots for voters who didn't vote    | 5 for recorded polls (voter signatures); 7 for secret polls                                        |
| The operator miscounts                                   | 3 (deterministic engine) + 5 (export)                                                              |
| The operator changes the rules mid-poll                  | 5 (rules freeze when the poll leaves Draft) + 6 (rules committed in the log)                       |
| The operator alters or drops ballots                     | 6 (receipts and inclusion proofs)                                                                  |
| The operator rewrites history after close                | 6 (consistency proofs and anchors)                                                                 |
| Ballots lost in a disaster look like tampering           | 6 (receipts only once durable, plus incident records)                                              |
| Rigged tie-breaks                                        | 3 (committed seed, optional drand)                                                                 |
| Early results influence voters                           | 5 (release policy); 7 (cryptographically enforced)                                                 |
| The operator learns how individuals voted                | 5 by policy only; 7 cryptographically                                                              |
| Coercion or vote-buying                                  | 5 partially (revoting); 7 partially. Not fully solvable for remote voting                          |
| A compromised integrator impersonates its users          | 5 (keys limited to the integrator's organisations); later (verify forwarded assertions)            |

## 8. Technology

| Area                 | Choice                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Language and runtime | TypeScript on Node 26                                                                                                               |
| Repository           | pnpm workspace: `engine`, `verifier`, `api`                                                                                         |
| Quality              | Strictest TypeScript settings, the same ESLint, Prettier and lefthook setup as SPAU, determinism lint rules, Vitest with fast-check |
| Counting             | Exact integer and BigInt fraction arithmetic ([ADR 0003](adr/0003-exact-arithmetic-in-counting.md))                                 |
| API                  | Fastify, JSON Schema (TypeBox) as the source of truth, generated OpenAPI                                                            |
| Storage              | PostgreSQL, with an append-only ballot log enforced by database permissions                                                         |
| Records              | RFC 8785 canonical JSON, SHA-256, RFC 6962, C2SP checkpoints, Ed25519 ([ADR 0006](adr/0006-canonical-json-records.md))              |
| Voter pages          | SvelteKit on `polledanswer.com`                                                                                                     |
| Deployment           | Docker Compose, self-contained in the repository                                                                                    |
| Code hosting         | Bitbucket (private) until phase 4, then GitHub (public)                                                                             |

## 9. Out of scope

- Opinion-poll research
- In-person voting equipment and US VVSG certification
- Any paid blockchain dependency
- Government elections, until the platform meets the Swiss requirements
