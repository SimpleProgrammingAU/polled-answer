# Polled Answer: Development Roadmap

_Revised 2026-10-17 after a design review, and 2026-12-27 once it was decided what 1.0.0 means. Decisions are recorded in [`docs/adr/`](adr/) and terms in [`GLOSSARY.md`](../GLOSSARY.md), whose vocabulary this document uses._

## 1. What we're building

One engine behind two products:

1. **An education platform** that shows how different voting methods count ballots, and how a result can be verified.
2. **A polling service** where organisations run polls whose results their audience can recompute and verify.

Both rest on a **tally engine** that counts ballots under many voting methods and explains every step it takes. The website will be `polledanswer.com` and the API `api.polledanswer.com`.

Opinion-poll research (sampling, weighting, margins of error) is out of scope.

## 2. Goals and constraints

- **Certification.** Design the protocol to the Swiss e-voting requirements, and pursue organisational certification (ISO/IEC 27001 or SOC 2) first. US VVSG certification describes a different product. ([ADR 0001](adr/0001-design-to-swiss-e-voting-certify-organisationally-first.md))
- **Integrity without a blockchain.** A single operator keeps a tamper-evident log. Trust in the count is split across guardians in phase 7. ([ADR 0002](adr/0002-tamper-evident-log-instead-of-blockchain.md))
- **No usage-based fees.** Nothing is charged per ballot or per poll. Everything is self-hosted except what ADR 0002 lists, and anything run by volunteers or donations is optional.
- **Anyone can deploy the API.** The repository alone is enough to run it. Server-specific configuration lives elsewhere. ([ADR 0005](adr/0005-standalone-with-spau-as-first-integrator.md)) The website isn't offered for others to run. ([ADR 0019](adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md))
- **Open source on publication.** Apache-2.0 headers from day one, and the repository is published on GitHub once the education API is live (phase 4), before any real ballot is cast. The website and its design system are source-available instead, under [a licence of their own](../packages/design-system/LICENSE.md).

## 3. Guiding principles

- **The tally engine is pure, deterministic and exact.** Same ballots and same rules give the same result on any machine. There is no clock, no randomness except a lot order passed in, drawn from a committed seed, no locale-dependent comparison, and no floating point. ([ADR 0003](adr/0003-exact-arithmetic-in-counting.md))
- **Ballot type is separate from voting method.** One ranked ballot set can be counted by instant-runoff, Borda or Schulze, which powers the most useful teaching feature: _same ballots, different winners_.
- **Every tally explains itself** with a structured, versioned trace.
- **Rules freeze when a poll leaves Draft.** Changing the voting method after seeing ballots is manipulation.
- **Anyone in a poll's audience can recompute its result** from the poll's data and the open-source engine.
- **No receipt until the ballot is durable on a second device.** ([ADR 0004](adr/0004-no-receipt-until-ballot-is-durable.md))
- **API-first.** JSON Schema is the source of truth, and the OpenAPI contract is generated from it.

## 4. Integrity levels, as a teaching framework

These are not per-poll settings. They describe what the platform guarantees as each phase lands.

| Level                 | Guarantees                                                                                                                                                               | Arrives in |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| Trusted               | The server counts correctly, and results are reproducible from the export                                                                                                | Phase 5    |
| Tamper-evident        | Merkle log, receipts, signed checkpoints and anchors. **Every poll**, once this phase ships, except that a deployment [can leave receipts off](#phase-6-integrity-layer) | Phase 6    |
| End-to-end verifiable | Encrypted ballots: the operator can't see individual ballots, yet anyone can verify the count. **A per-poll option for secret polls**                                    | Phase 7    |

## 5. Phases

```mermaid
graph LR
  P1[1 Foundations] --> P1a[1a Documentation checks]
  P1a --> P2[2 Method planning]
  P2 --> P3[3 Tally engine]
  P3 --> P4[4 Education API]
  P4 --> P4a[4a Education site]
  P4a --> P5[5 Polling API]
  P5 --> P6[6 Integrity layer]
  P6 --> P7[7 Verifiable secret ballot]
  P6 --> P8[8 Hardening and certification]
```

Phase 1a comes before phase 2, so the specs phase 2 writes are checked from the start.

Each phase ends with a package release of each package it changed, and phase 6 with one of the API, the engine, the schemas and the verifier, as 1.0.0 ([CONTRIBUTING](../CONTRIBUTING.md#package-releases)).

There are three milestones: the first real poll, at the end of phase 5, 1.0.0, at the end of phase 6, and an independent security review, in phase 8. [Versioning](versioning.md#what-100-means) says what 1.0.0 means, what it needs and what it doesn't promise.

---

### Phase 1: Foundations

**Goal:** set up the repository and record what everything else builds on.

- **Threat model.** Adversaries, what each one wants, and which phase mitigates it ([`threat-model.md`](threat-model.md)).
- **Repository scaffolding.** A private Bitbucket repository with:
    - a pnpm workspace with `engine`, `verifier` and `api` packages;
    - Node 26 and modern modules (ESM) only;
    - TypeScript's strictest settings: `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`;
    - ESLint (typescript-eslint's strict rules and unicorn), Prettier and lefthook;
    - Vitest with fast-check;
    - Apache-2.0 licence headers;
    - CI on Bitbucket Pipelines.
- **Determinism lint rules** for `engine` and `verifier`. `engine` has zero runtime dependencies. `verifier` may use only an allowlist of audited cryptography libraries (`@noble/hashes`, `@noble/curves`).
- **API conventions.** REST under `/v1`, the error format, pagination and idempotency keys. Schemas are written once as JSON Schema with TypeBox, served by Fastify, and the OpenAPI document is generated from them.
- **Versioning.** How packages are versioned, released and deprecated ([`versioning.md`](versioning.md)), brought forward from phase 8.

**Exit:** CI passes on the skeleton, the lint rules reject a `Date.now()` in `engine`, and the threat model and API conventions are written.

---

### Phase 1a: Documentation checks

**Goal:** check documentation as strictly as code, before phase 2 starts writing specs.

- **Doc comments.** Every part of a package's API has a doc comment, as [CONTRIBUTING](../CONTRIBUTING.md#doc-comments) lists it. It carries `@param`, `@returns`, `@throws` and `@example` where they apply, `@since` once its package has been released, and `@deprecated` from 1.0.0. eslint-plugin-jsdoc and eslint-plugin-tsdoc check the comments, and TypeDoc generates documentation from them.
- **Markdown.** ESLint lints the docs with `@eslint/markdown`.
- **Links and citations.** Links between docs, and citations of ADRs and doc sections in comments and docs, must resolve.
- **OpenAPI descriptions.** Every route, schema property and shared schema in the OpenAPI document has a description, or the app refuses to start.
- **Spelling.** cspell checks code, comments and docs in Australian English.
- **Glossary terms.** Comments and docs are checked against a chosen list of the terms the glossary says to avoid.
- **Changelogs.** Each released package's changelog has an entry for its current version.

**Exit:** `pnpm check` fails on an undocumented export, a broken link or citation, an undescribed schema property, a misspelling, an avoided term or a missing changelog entry, and the repository passes it.

---

### Phase 2: Method planning

**Goal:** decide exactly which voting methods to build, and specify each one before any engine code.

The method specs, and the pages they share, live in [`docs/methods/`](methods/README.md), laid out as [ADR 0012](adr/0012-what-a-spec-version-specifies-never-changes.md) decides.

- **Ballot types.** Each ballot type's shape, parameters and validity rules, which every method spec names: single choice, multi-choice, ranked, scored and graded, as [ballot types version 1](methods/ballot-types/1.md) defines them.
- **Catalogue.** Method families and the voting methods in each. Each voting method has an identifier, such as `au-stv-senate`, and a [catalogue entry](methods/README.md#a-catalogue-entry) that gives its family and ballot type, whether it fills one seat or several, whether it's proportional, the voting criteria it passes and fails, such as the Condorcet winner criterion, and the parameters it adds to its ballot type's, such as the number of seats. It has two levels: each voting method belongs to exactly one family, and a poll names a voting method, never a family.
- **Spec template.** Each **family page** explains the shared idea, for teaching. Each **method spec** is complete on its own, read with the ballot types and tie-break framework it names, and never written as differences from its family. It covers:
    - the ballot type and parameters;
    - the exact counting rules, citing official rules where they exist;
    - ballot validity rules;
    - which voting criteria it passes and fails, with sources;
    - worked examples;
    - its golden datasets.

    The [family-page](methods/templates/family-page.md) and [spec-version](methods/templates/spec-version.md) templates lay each out, and [Plurality's spec version 1](methods/specs/plurality/1.md) is the first method spec written from them.

- **Tie-break framework.** How each spec version declares its tie-break points, what the rules that break a tie may use, and the lot order that breaks whatever they leave, drawn from a seed fixed before the poll opens, as [version 1](methods/tie-breaks/1.md) sets out. drand, as an optional extra, arrives with the poll log in phase 5, as [drand](drand.md) specifies.
- **Golden datasets.** Each source located and its terms of use checked, as [the golden datasets](methods/datasets.md) list them: Burlington 2009, the Alaska 2022 special election, PrefLib's Glasgow 2007, Debian's 2006 leader election, the AEC's Senate formal-preference data, and Elections ACT's 2024 ballot data.
- **Specs, in build order,** confirmed once the catalogue showed what each voting method needs. 1a to 1c need only the ballot types [version 1](methods/ballot-types/1.md) defines, and 1c a number of seats as well.
    - **1a.** Plurality (`plurality`), Approval (`approval`), Score (`score`).
    - **1b.** Instant-runoff (`instant-runoff`), Condorcet (Schulze `schulze`, Ranked Pairs `ranked-pairs`, Copeland `copeland`), Borda (`borda`).
    - **1c.** STV under the Australian Senate's counting rules (`au-stv-senate`).
    - **1d (specified later).** Instant-runoff under the Australian House of Representatives' rules (`au-instant-runoff-house`), Meek STV (`stv-meek`), Hare-Clark under Tasmania's and the ACT's rules (`au-tas-hare-clark`, `au-act-hare-clark`), STAR (`star`), Majority Judgment (`majority-judgment`), party-list (D'Hondt `dhondt`, Sainte-Laguë `sainte-lague`, largest remainder with the Hare quota `largest-remainder-hare`), Block (`block`) and Proportional Approval (`proportional-approval`). Block comes first, in [phase 5](#phase-5-polling-api). Two of the others ask more of later phases:
        - **Proportional Approval:** finding its exact winners is NP-hard, since it compares every set of as many options as there are seats: 184,756 sets for 10 seats among 20 options. Its spec bounds a poll's size, or follows sequential Proportional Approval, which would be a separate voting method.
        - **Party-list methods** can give one option several seats, so phase 3's result and trace allow for an option that holds more than one.

    Two-round runoff moved to [Later](#later), since a runoff is a second poll, and a poll has one question and one result.

**Exit:** specs for 1a–1c approved.

---

### Phase 3: Tally engine

**Goal:** implement the approved specs as a pure library.

- **Ballot types,** validated as [ballot types version 1](methods/ballot-types/1.md) defines them.
- **Voting methods 1a–1c**, implemented from their specs. 1d trails as its specs are approved.
- **Exact arithmetic:** integers and BigInt fractions only, with rounding only where a method's rules specify it. Identical ballots are grouped before counting.
- **Trace schema v1,** [`packages/schemas/trace/1.json`](../packages/schemas/trace/1.json), whose events are named in the [glossary](../GLOSSARY.md)'s terms:
    - `RoundStarted`: a round starts, in a count that goes in rounds;
    - `QuotaComputed`: the quota, in an STV count;
    - `TotalsComputed`: each option's total, with the round's exhausted ballots under instant-runoff, or its exhausted votes and votes lost to rounding under Australian Senate STV;
    - `HeadToHeadCountsComputed`: each option's head-to-head count over each other option;
    - `StrengthsComputed`: each option's strength over each other option, under Schulze;
    - `DefeatKept` and `DefeatSetAside`: each defeat that Ranked Pairs keeps or sets aside, in the order it takes them, which the schema fixes where the spec leaves it open;
    - `BallotsTransferred`: a transfer, with the ballots each option receives and those that are exhausted;
    - `OptionElected` and `OptionExcluded`: an option elected or excluded;
    - `TieBroken`: a tie broken, as [tie-break framework version 1](methods/tie-breaks/1.md#what-the-trace-records) says;
    - `ResultDeclared`: the result.

    These cover voting methods 1a–1c. A 1d method whose count they can't express, such as a party-list method's allocation of seats, brings its events in a later version of the trace schema.

    Every number a count works out from the ballots, such as a total, is written as a decimal string, and a fraction, such as a transfer value, as one string of its numerator and denominator, such as `3/8` ([ADR 0014](adr/0014-a-trace-writes-a-counts-numbers-as-decimal-strings.md)).

- **The result,** in trace schema v1: the engine version that counted it, and the options elected, one for each seat filled, in the order the spec version gives them, so an option that wins several seats, under a party-list method, is in it once for each. A result that calls for a runoff, or reports a tie, waits for a later version of the trace schema, with [runoff polls](#later).
- **Tests:**
    - unit tests per method;
    - property-based tests, such as "ballot order never changes the result" and "a Condorcet method always elects the Condorcet winner when one exists";
    - tests of each spec's worked examples, and golden tests of its golden datasets, including the AEC's official distributions of preferences;
    - cross-checks against independent implementations;
    - a trace that holds a total beyond JavaScript's safe integer range, as Score's can.

**Exit:** 1a–1c pass their golden and property tests and produce traces. The engine counts the largest Senate state dataset in **under 5 minutes** on the production server, and runs in the browser on polls of up to **100,000 ballots**. These targets can be revised. [CONTRIBUTING](../CONTRIBUTING.md#performance-targets) says how each is measured.

---

### Phase 4: Education API, and the first deployment

**Goal:** ship the engine as teaching material, and deploy for the first time.

- **Method catalogue** `GET /methods`: families and voting methods, built from the phase 2 specs.
- **Sandbox** `POST /tally`: ballots in, result and trace out, nothing stored.
- **Compare** `POST /compare`: one ballot set counted by several voting methods, side by side.
- **Chances** `POST /chances`: how much a result depended on the lot order, as the share of all possible lot orders that elect each option.
- **Limits** on what a request may hold and on what each address may ask for in a minute, so that nobody can stop the API by asking it to count ([ADR 0018](adr/0018-the-sandboxs-limits-are-part-of-the-apis-contract.md)).
- **Scenarios** `GET /scenarios`: curated ballot sets that show a phenomenon, such as the spoiler effect, centre squeeze, a Condorcet cycle or a monotonicity failure, plus real elections from the golden datasets that may be redistributed.
- **Deployment anyone can reproduce:**
    - **For everyone:** the repository's own `compose.yml`, a `.env.example` and a [deployment guide](deployment.md). The API stores nothing yet, so there's no Postgres until phase 5.
    - **For the production server:**
        - **`utils/docker`:** a fragment that builds the API's image from the repository, and joins nginx's network.
        - **`utils/nginx`:** an `api.polledanswer.com` vhost with its own certificate.

        Each change goes in as a migration entry, following those repositories' conventions.
- **Publication [on GitHub](https://github.com/SimpleProgrammingAU/polled-answer).** Before publishing:
    - write the README, deployment guide, `LICENSE`, `SECURITY.md` and `CONTRIBUTING.md`;
    - get CI passing on GitHub Actions;
    - scan the full git history for secrets.

**Exit:** the education API is live at `api.polledanswer.com`, and the repository is public.

---

### Phase 4a: Education site

**Goal:** show anyone, not only a programmer, that the same ballots can have different winners.

- **A design system** that all of Polled Answer's pages are built from. It meets WCAG 2.2 AA, and stays neutral, so that nothing makes one option look favoured.
- **A website package,** built with SvelteKit, which phase 5's pages build on. Its accessibility is checked in CI. It has the design system's licence, so only the maintainer runs it ([ADR 0019](adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md)).
- **One page** that counts a scenario's ballots, or ones that a visitor enters, under several voting methods, side by side. A visitor's ballots are kept nowhere but in their browser. The full website comes [later](#later).
- **A page about AI,** which says how it's used in Polled Answer, and that the logo is temporary.
- **Deployment** to `polledanswer.com`, in place of its placeholder page.

**Exit:** the education site is live at `polledanswer.com`, and compares a scenario's ballots through the production API.

---

### Phase 5: Polling API

**Goal:** organisations run real polls, at their own risk until [1.0.0](versioning.md#what-100-means). At this stage the server is trusted to count correctly.

- **Decisions the poll log waits for,** since a record's schema never changes once it's published:
    - how a member replaces a lost credential, when whatever replaces it is also a way to impersonate them;
    - how several polls share one roll, so that a meeting that runs five polls doesn't enrol its members five times;
    - whether a poll offers abstention, when a motion passes, such as one that needs 75%, and what a poll says when too few members voted. Polled Answer decides whether a motion passed, under rules frozen with the poll;
    - what a poll holds about its question and options, such as each option's name and description, and the order a ballot shows them in.
- **Organisations and organisers.** Polls belong to organisations. Organisers sign in with passkeys, with single-use recovery codes and an optional second passkey, and sign each amendment they make with one. Organisers acting through an integrator have no passkey here, so their amendments carry the integrator's request instead.
- **Poll lifecycle** and **poll settings**, as in [§6](#6-poll-model), including roll review, trust points and annulment.
- **Electorates, enrolment and credentials:**
    - **Restricted electorates only.** Those that anyone may join wait for [phase 8](#phase-8-hardening-and-certification), with the protection from abuse that they need.
    - **Credentials:** invite codes and passkeys.
    - **Enrolment links:** sent by Polled Answer when SMTP is configured, or handed out by a link distributor otherwise, which the poll records as a trust point.
- **Ballots:** validated against the ballot type, with at most one counted per credential, revoting as a per-poll setting, and idempotency keys.
- **Block voting** (`block`), specified and counted before the other voting methods in 1d, because many clubs and associations elect their committees that way.
- **Results and export:** the result with its trace, and the poll's data, to its audience. Whether a poll's result also says how much it depended on the lot order, as the sandbox can, is decided in this phase.
- **A poll log per poll,** holding:
    - the frozen rules;
    - each commitment of the roll and its credential set, salted per entry so nobody can test a guessed name against it, and never the names themselves;
    - the commitment of the seed's committed value before the poll opens, and its reveal once the poll closes, or once a live result breaks a tie by it, as the [tie-break framework](methods/tie-breaks/1.md#the-seed) requires. A poll can choose a [drand round](drand.md), which the commitment names and the reveal follows;
    - ballots;
    - each step from Draft towards Tallied;
    - every amendment: an extension, a return to Enrolling, a widened disclosure, an added trust point, a [drand fallback](drand.md#when-the-round-cant-be-fetched), a cancellation, an annulment or a recount.

    Records are canonical JSON ([ADR 0006](adr/0006-canonical-json-records.md)). The roll's reviewers, and each member for their own entry, get the salts they need to check its commitment. Until phase 6, the operator is trusted to keep the poll log intact.

- **Pages** on `polledanswer.com`, added to phase 4a's website. Passkey ceremonies only work in a page on that domain. Another operator's deployment needs pages of its own ([ADR 0019](adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md)).
    - **For voters:** enrol and vote.
    - **For organisers:** sign in, and run a poll from Draft to Tallied, with each amendment it needs.
    - **For roll review:** the names and the count, for the roll's reviewers. Each member can also check that they're on it themselves.
    - **For the audience:** the result, how the count reached it, and the poll's data.
- **The operator's tools:** approve integrators, and organisations if this phase decides that they need it, recount the polls that a published engine bug affects, and see which polls need attention, without changing the database by hand.
- **Privacy:** a privacy policy, terms, and limits on what personal data is collected and how long it's kept, API logs included. Personal data never enters the poll log, but a recorded poll whose audience is the public publishes who cast each ballot, permanently. Another operator's deployment needs a policy and terms of its own.
- **A notice until 1.0.0,** which organisers see before they open a poll, and voters before they vote. It says that the poll is run at its organisers' own risk, and that there's been no independent security review. At `api.polledanswer.com`, it also says that other applications share the polls' database server, for as long as they do. An integrator shows it to its own users before they open a poll.
- **Integrators:**
    - the operator approves each integrator and issues its key, which can be rotated and revoked;
    - a key acts only in organisations created through it;
    - every action is logged as "integrator X, for user Y, in organisation Z";
    - an integrator never enrols or votes for anyone.
- **`spau-api-polls`:** a thin API on the SPAU platform that holds an integrator key. It checks the `orgs` claim in `X-Spau-Identity` on every request, so SPAU users act only in their own organisations. Built from `spau-api-template`.
- **Storage:** PostgreSQL, which joins the API in the repository's `compose.yml`. The production server uses its shared `db` instead until that server is rebuilt on new hardware, and then a Postgres of Polled Answer's own. If the server is rebuilt before any poll is stored in the shared `db`, Polled Answer never uses it. So that moving takes only a dump and a restore, phase 5 needs nothing from Postgres but a database and ordinary roles of its own: no superuser, and no setting that covers the whole Postgres. Poll logs are append-only, enforced by database permissions. Migrations run at startup under an advisory lock.
- **Before the first real poll:**
    - an in-house security review of the polling API and its pages, against the [threat model](threat-model.md);
    - monitoring, which alerts the operator when the API or a page is down, when a poll hasn't opened, closed or been counted on time, when a backup fails, and when the disk fills;
    - a tested restore: a backup is restored elsewhere, and a poll recomputed from it.

**Exit:** an organisation runs a real poll from Draft to Tallied, and a SPAU client does the same through the portal.

---

### Phase 6: Integrity layer

**Goal:** every poll becomes tamper-evident, and Polled Answer reaches [1.0.0](versioning.md#what-100-means).

- **Each poll log becomes a Merkle log** (RFC 6962 hashing), which also holds incident records. Whether to use Tessera or an in-house log is decided by ADR. What happens to phase 5's poll logs is decided in this phase. Hashing one then can prove only that nothing in it has changed since. The API refuses to start on a restored log that's shorter than its latest published checkpoint.
- **Receipts** with inclusion proofs, issued only once the ballot is durable on a second device ([ADR 0004](adr/0004-no-receipt-until-ballot-is-durable.md)). A spike designs the mechanism; streaming Postgres's write-ahead log to a separate disk is the leading option. A deployment can leave receipts off, such as one with no second device. Its checkpoints and anchors then show that a poll log was never rewritten, but not that every ballot got into it, which its polls record as a [trust point](threat-model.md#5-trust-points).
- **A Postgres of Polled Answer's own at `api.polledanswer.com`.** Whatever the spike chooses, receipts there wait for it. The write-ahead log covers every database in a Postgres, so streaming a shared one would copy other applications' data too, and could hold up their writes.
- **Credential check:** a member can see whether a ballot was cast with their credential, which exposes an impersonator. It never shows how many, so it doesn't reveal a revote to a coercer.
- **Signed checkpoints** in the C2SP format, with consistency proofs. Publishing a checkpoint publishes turnout (see [§6](#6-poll-model)).
- **Anchors:** at least two independent providers per checkpoint.
    - OpenTimestamps, through the public calendars, with a self-hosted calendar as the fallback;
    - an RFC 3161 timestamp authority, once its terms of use are checked.
- **Audit endpoints:** checkpoints, inclusion proofs and consistency proofs.
- **Verifier** as a CLI and in the browser, plus voter pages to **check a receipt** and **verify a result**.
- **Publishing to npm** each package that checking a result needs, from CI, so that anyone can get the engine version that a result names, and match it to its commit.
- **A new notice,** in place of phase 5's. It says what 1.0.0 promises and, until there's been one, that there's been no independent security review.
- **Signing key management:** a KMS, a published key history and a rotation procedure.
- **Protection from attacks by many addresses,** which have to be stopped in front of the API. Voting is kept apart from the sandbox, so that costly counts can't slow a ballot down.
- **Load testing:** the rush at poll close, and many voters behind one address, such as an AGM on the venue's Wi-Fi. It settles how large a poll 1.0.0 supports.

> **Teaching caveat:** until phase 7, a receipt plus the published ballots lets a voter prove how they voted, which enables vote-buying. Secret polls that need protection against coercion wait for phase 7.

**Exit:** in production, with only the data its audience can see, a third party confirms a ballot's inclusion, confirms the poll log was never rewritten, and recomputes the result. The API, the engine, the schemas and the verifier are released as 1.0.0.

---

### Phase 7: Verifiable secret ballot

**Goal:** the operator can't see individual ballots, yet anyone can verify the count. This becomes an option on each secret poll.

- **Spike first:** evaluate ElectionGuard, a Helios-style design and a custom build, and record an ADR.
- **Guardians:** the poll key is split among guardians (threshold decryption), set up in a key ceremony.
- **Encrypted ballots,** with zero-knowledge proofs that each ballot is well-formed, signed by the voter's credential.
- **Cast-as-intended checks** via the Benaloh challenge.
- **Counting depends on the method:**
    - **homomorphic tallying** for additive methods: Plurality, Approval, Score, Borda, and Condorcet via encrypted head-to-head counts;
    - a **verifiable mixnet** for sequential methods: instant-runoff and STV.
- **Unlinkable eligibility:** anonymous credentials (RFC 9474 blind signatures) where they're needed.

**Exit:** an independent verifier confirms an encrypted poll's tally without any secret key.

---

### Phase 8: Hardening and certification

**Goal:** Polled Answer is reviewed and certified by someone independent, and takes on polls that anyone may join. [1.0.0](versioning.md#what-100-means) waits for none of it. E-voting researchers may be asked to look at the integrity layer's design sooner, from phase 6.

- **Security:** an independent security review and penetration test, once Polled Answer's use or income justifies the cost, then a revisit of the [threat model](threat-model.md). Dependency and supply-chain checks.
- **Unrestricted electorates,** which anyone may join, with rate limits and abuse detection to raise the cost of joining more than once. Such a poll tells its organisers and its audience that one person may have voted more than once.
- **Organisational certification:** ISO 27001 or SOC 2 readiness, then the audit.
- **Hosting review:** an audit may not accept a home server. The container deployment keeps a move to a data centre cheap.
- **Operations:** disaster-recovery drills.
- **Developer experience:** published API docs and a client SDK.

**Exit:** organisational certification achieved.

---

### Later

- The 1d voting methods, except Block voting, which [phase 5](#phase-5-polling-api) counts
- Runoff polls: when a poll's result calls for a runoff, Polled Answer creates the next poll, linked to it, and can open it automatically. Two-round runoff, and the other voting methods that need more than one round of voting, such as the exhaustive ballot, wait for it.
- Ethereum wallet credentials
- EAS export of records
- Integrators forwarding signed identity assertions for Polled Answer to verify
- Anonymous credentials from an outside identity issuer, proving each member is a distinct, eligible person without showing names
- Volunteer witnesses who verify and co-sign checkpoints
- An IPFS mirror of the audit bundle of each tallied poll whose audience is the public, on the operator's own node and volunteers'
- Integrity explainers in the education API: a receipt verified step by step, for visualising
- Reminder emails to members
- Webhooks that tell an integrator what has happened to its polls
- Pages in languages other than English
- Results as a PDF or a CSV file
- The full website, in this repository
- How each voting method's count went, on the page that compares them, such as each round and who was eliminated
- Certification to the Swiss standard for government elections

## 6. Poll model

- **A poll is one question:** one set of options, one voting method and one result. It belongs to an organisation.
- **Lifecycle:** Draft → Enrolling → Scheduled → Open → Closed → Tallied, then Annulled if the organisation declares the result void, or Cancelled at any point before Tallied. Each step from Draft towards Tallied is recorded in the poll log. Every other change after the rules freeze, including a cancellation or an annulment, is an amendment there ([ADR 0008](adr/0008-results-are-superseded-or-annulled-never-rewritten.md)).
    - **Draft:** the rules can change. They freeze when the poll leaves Draft, and their hash is published. The frozen rules name the newest spec version of the voting method that the deployment's engine counts.
    - **Enrolling:** members obtain credentials. Polls with an unrestricted electorate skip this state.
    - **Scheduled:** enrolment is closed, and the roll and its credential set are committed, so the roll can be reviewed, by the electorate or by scrutineers (see _Roll review_). The operator, organisers and the reviewers see names and the count. The public sees only the count, and each member can check they're on the roll. An amendment can return the poll to Enrolling to fix mistakes.
    - **Open:** the electorate is final. The closing time can be extended, never brought forward, by an amendment with a reason.
    - **Tallied:** the result records the engine version that counted it. When the operator publishes a bug in how that engine version counts the poll's voting method, it recounts the poll under the corrected engine, without needing the organisation's consent, and the recount supersedes the result by amendment. An error in a spec is fixed by a new spec version and causes no recount.
    - **Annulled:** an organiser in the poll's organisation declares the result void, by an amendment with a reason. The count stays published, and a recount still supersedes it, but the poll stays Annulled. The operator never annuls a poll: it publishes an incident record, and the organisation decides.
    - **Cancelled:** possible any time before Tallied. It's recorded, never deleted, and a cancelled poll is never tallied.
- **Electorate:** restricted, to the members on its roll, or unrestricted, so that anyone may join. Unrestricted ones arrive in [phase 8](#phase-8-hardening-and-certification).
- **Settings,** frozen with the rules:
    - **Secrecy:** a secret poll (the default) or a recorded poll.
    - **Audience:** the public, or the electorate. Restricted electorates default to the electorate, unrestricted ones to the public.
    - **Public disclosures,** for polls whose audience is the electorate: turnout, the result, the full count with its trace, and the audit verdict with its checkpoints. These can be widened later by an amendment, never narrowed. Publishing checkpoints publishes turnout.
    - **Release:** at close (the default), or live. Live results are allowed only in recorded polls, because live tallies in a secret poll show how a member voted to anyone who knows when they voted.
    - **Revoting:** off by default. When it's on, a later ballot supersedes the earlier one, and both stay in the poll log.
    - **drand:** on by default wherever the deployment enables it, so the poll's seed is drawn with a [drand round](drand.md) after it closes. Without one, the seed is a trust point.
    - **Roll review,** for restricted electorates: by the electorate (the default), or by scrutineers the organisation appoints, who may not be organisers in it. Choosing scrutineers is a trust point.
    - **Trust points:** what the poll relies on that Polled Answer can't verify, such as enrolment links handed out by a link distributor ([threat model §5](threat-model.md#5-trust-points)). An amendment can add one later, saying how many members it affects. One is never removed.
- **Participation:** in a secret poll, organisers and the audience see turnout only. Only the operator, and whoever holds a member's credential, can learn whether that member voted. The operator knowing is a trust point, unless a phase 7 poll uses unlinkable eligibility.
- **Credentials:** an invite code (low stakes, and the operator is trusted), a passkey (the default for serious polls), or later an Ethereum wallet. One ballot per credential is counted. One per _person_ depends on the roll, and can't be guaranteed for an unrestricted electorate.

## 7. Threat coverage

The [threat model](threat-model.md) lists every threat, the phase that mitigates it and how, and what each phase still trusts. In short, phase 5 trusts the operator but lets anyone recompute the count, phase 6 makes tampering detectable where the deployment issues receipts, and phase 7 stops the operator seeing secret ballots. Fake identities in unrestricted electorates, which wait for phase 8, and coercion in remote voting can't be fully solved.

## 8. Technology

| Area                 | Choice                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language and runtime | TypeScript on Node 26                                                                                                                                                         |
| Repository           | pnpm workspace: `engine`, `schemas`, `verifier`, `api`, `design-system`, `website`                                                                                            |
| Quality              | Strictest TypeScript settings, ESLint (typescript-eslint's strict rules, unicorn and @eslint/markdown), Prettier and lefthook, determinism lint rules, Vitest with fast-check |
| Counting             | Exact integer and BigInt fraction arithmetic ([ADR 0003](adr/0003-exact-arithmetic-in-counting.md))                                                                           |
| API                  | Fastify, JSON Schema 2020-12 (TypeBox) as the source of truth, generated OpenAPI ([ADR 0009](adr/0009-json-schema-2020-12.md))                                                |
| Storage              | PostgreSQL, with append-only poll logs enforced by database permissions                                                                                                       |
| Records              | RFC 8785 canonical JSON, SHA-256, RFC 6962, C2SP checkpoints, Ed25519 ([ADR 0006](adr/0006-canonical-json-records.md))                                                        |
| Website              | SvelteKit on `polledanswer.com`, built into static files ([ADR 0020](adr/0020-the-website-is-static-files-and-the-browser-calls-the-api.md))                                  |
| Deployment           | Docker Compose, self-contained in the repository                                                                                                                              |
| Code hosting         | [GitHub](https://github.com/SimpleProgrammingAU/polled-answer), public since phase 4. Private on Bitbucket before then                                                        |

## 9. Out of scope

- Opinion-poll research
- In-person voting equipment and US VVSG certification
- Any paid blockchain dependency
- Government elections, until the platform meets the Swiss requirements
- Proxy votes and weighted votes, which break the rule that one ballot is counted per credential
