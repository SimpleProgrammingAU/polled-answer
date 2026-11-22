# Seeds drawn with drand

How a poll can draw its seed from a drand round as well as its committed value, so that nobody, its operator included, can choose the seed. drand is an optional extra ([ADR 0002](adr/0002-tamper-evident-log-instead-of-blockchain.md)). A poll counts exactly as [tie-break framework version 1](methods/tie-breaks/1.md) says, with drand or without it: drand changes only where the seed comes from.

The poll log's records carry this out in [phase 5](roadmap.md#phase-5-polling-api), so no poll uses it before then. This page fixes how a seed is drawn and checked, and phase 5 gives the records' fields and names. Until then, this page can change. From then on, a change to how a seed is drawn is a new version of the seed records' schema, which its `$id` names ([ADR 0010](adr/0010-schema-ids-name-the-format.md)), and this page keeps every version's rule, so a poll is always checked by the rule it committed to.

## Why drand

Framework version 1 fixes a poll's seed before the poll opens, so nobody can choose it after seeing a ballot. Whoever draws it, the operator's deployment, could still try one seed after another until one favoured an option, so without drand the seed is a trust point ([What the seed guarantees](methods/tie-breaks/1.md#what-the-seed-guarantees)).

[drand](https://drand.love) is a public source of randomness, run by the League of Entropy, a group of independent organisations. At set times it publishes numbered rounds, each with a signature that only a threshold of the network's nodes, which those organisations run, could make together, so nobody knows a round's randomness before it's published. A poll that uses drand draws its seed from its committed value together with a round published after the poll closes. The committed value is fixed before the poll opens, so the operator can't try values against a round that nobody knows yet.

## The network

A poll's round comes from drand's quicknet network, which this page pins:

- **Chain hash:** `52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971`
- **Public key:** `83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a`
- **Scheme:** `bls-unchained-g1-rfc9380`, so each round is signed on its own, and one round's signature is checked against the public key alone.
- **Genesis:** 1692803367 in Unix time (2023-08-23T15:09:27Z), the time of round 1.
- **Period:** 3 seconds between rounds.

drand's relays publish these values, such as `https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/info`. A poll names its network by the chain hash, so another network could become an option later, pinned here beside quicknet.

## The setting

Whether a poll uses drand is one of its settings, frozen with its rules ([roadmap §6](roadmap.md#6-poll-model)). It's on by default wherever the deployment enables drand, and an organiser can turn it off while the poll is in Draft. A deployment can disable drand for all its polls, since the platform works without it. Either way, the frozen rules show the poll's audience whether its seed is a trust point.

## Choosing the round

A poll's round is the first quicknet round whose time is after the poll's closing time. Round _r_'s time is the genesis plus (_r_ − 1) × 3 seconds, so for a closing time _t_ in Unix time, the round is ⌊(_t_ − 1692803367) ÷ 3⌋ + 2. Every ballot is cast before the round exists, so nobody, the operator included, can know the seed while the poll is open.

An amendment that extends the poll's closing time also moves its round to the first after the new closing time, and names it. An extension is made while the poll is open, before its old round could be published, so it never lets the operator choose between rounds it has seen.

## Committing

Before the poll opens, its poll log records:

- the network's chain hash;
- the round;
- the commitment: the SHA-256 hash of the committed value, 32 random bytes the deployment draws.

The committed value stays unrevealed until the round is published. So even if a threshold of the drand network's nodes learnt a round early, they still couldn't work out the seed.

A poll without drand records the same commitment, and its committed value is its seed, as framework version 1's [Committing the seed](methods/tie-breaks/1.md#committing-the-seed) describes.

## Drawing the seed

Once the round is published:

1. The round's randomness is the SHA-256 hash of its signature's 48 bytes. drand publishes the randomness beside the signature.
2. The seed is the SHA-256 hash of the committed value's 32 bytes followed by the randomness's 32 bytes.

The poll log then reveals the committed value and the round's signature, and the poll's lot order is drawn from the seed as the framework says.

## Checking it

A verifier checks a poll's seed from its poll log and this page alone, without contacting drand:

1. The commitment is the SHA-256 hash of the revealed committed value.
2. The round is the first quicknet round after the poll's closing time, as the last extension left it.
3. The round's signature is valid. It's a BLS signature on the G1 group of the BLS12-381 curve, checked against quicknet's public key. Its message is the SHA-256 hash of the round's number as 8 bytes, most significant first, hashed to the curve as RFC 9380 says, with the domain separation tag `BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_`.
4. The randomness and the seed are as [Drawing the seed](#drawing-the-seed) says.

A poll that fell back has no signature to check, so steps 3 and 4 change. Its poll log holds the amendment that fell back, which must be at least 24 hours after the round's time ([When the round can't be fetched](#when-the-round-cant-be-fetched)), and its seed is its committed value.

The verifier then draws the lot order from the seed, as for any poll, and checks each tie-break with it.

## When the round can't be fetched

**At the count.** Any of drand's relays can supply the round, because its signature is what's checked, not the relay. While none can, the count waits and tries again, and the poll stays Closed. Nothing falls back automatically. A fallback the operator could set off would give back the choice drand takes away, since the operator could claim an outage whenever the published round didn't suit it.

If the network stops for good, an organiser can make the poll fall back by an amendment, made at least 24 hours after the round's time. The committed value becomes the seed, as in a poll without drand, and the amendment adds the seed as a trust point ([threat model §5](threat-model.md#5-trust-points)). The seed is final from then on, even if the round is published later. Nobody can prove that a round couldn't be fetched, so the fallback is the organiser's choice: once the 24 hours have passed, they could make it even with the round published. That's why it waits a day, and why it records the trust point, so the poll's audience sees it.

**At a recount.** A recount never contacts drand. The poll log holds the round's signature, which the recount checks offline against the public key on this page, as [Checking it](#checking-it) says. So a recount repeats every tie-break whether or not drand can be reached, years later included. A poll that fell back holds its amendment instead, and its seed is its committed value.

## Live results

A recorded poll can release its results live ([roadmap §6](roadmap.md#6-poll-model)), and a live count can tie. Nobody can know a drand poll's seed until its round is published, after the poll closes, so its live count shows such a tie unbroken until then. Phase 5 decides whether a poll without drand reveals its seed early to break the tie instead.

## Polls without drand

A poll that doesn't use drand is untouched by this page. Its committed value is its seed, committed and revealed as the framework says, and it counts exactly as the framework describes. With drand or without it, the seed is 32 bytes and the lot order is drawn from it in the same way, so no spec version counts differently either way.

## Worked example

The framework's [worked example](methods/tie-breaks/1.md#worked-example) has a poll with four options, `alice`, `bob`, `carol` and `dave`. Here, its seed's 32 bytes are the committed value of a poll that uses drand and closes at 2026-11-01T00:00:00Z, which is 1793491200 in Unix time:

```text
000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f
```

Its commitment is the same as in the framework's example:

```text
630dcd2966c4336691125448bbb25b4ff412a49c732db2c8abc1b8581bd710dd
```

The poll's round is ⌊(1793491200 − 1692803367) ÷ 3⌋ + 2 = 33562613, whose time is 2026-11-01T00:00:03Z. drand's relays publish it, at `https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/33562613`, with this signature, which is valid for quicknet's public key:

```text
b5869af8906262b3ed153a679df8e73005f0b5520943500f7a7ea266bde173f5ffe6adbea3752f3dd2acdf6c0ca90c32
```

The SHA-256 hash of the signature's bytes is the round's randomness:

```text
a237769e314029e48fd27e201e0fded8192baa92ab40c3f7ee3a285501bb7f52
```

The seed is the SHA-256 hash of the committed value followed by the randomness:

```text
79734bfd62d227ddf8cd2f4d58c52a3978244454d86a2addae668da8bb25fa70
```

Each option's lot is drawn from that seed, as the framework says:

| Option  | Lot                                                                |
| ------- | ------------------------------------------------------------------ |
| `alice` | `830a7c9a1aeddc1ffbd1dc5a4007f8a3adf05bc246bf6a186c2a35e412e5e699` |
| `bob`   | `de2e799cbde2cc004f7073b8b6f33718531b734ccde19b59bafccc2e22d32e4a` |
| `carol` | `321b80cc5988d0a6aa75719638aafb2be04c9e4dad1de0053ffe5f42bdc45c61` |
| `dave`  | `852a0ecdb0bf4eac1ed367ee97f26ed966ea2902005ea9b01582a2c47dc62ee4` |

Ordered by lot, lowest first, the lot order is `carol`, `alice`, `dave`, `bob`. Without drand, the same committed value is the seed, and the lot order is the framework's `bob`, `alice`, `carol`, `dave`. So the framework example's tie between `alice` and `carol`, with the count choosing one of them to elect, elects `carol` here, where it elects `alice` without drand.

### Reproducing it

This script works out the round, checks its signature, and reproduces the seed, each lot and the lot order with Node.js. It checks the signature with [`@noble/curves`](https://github.com/paulmillr/noble-curves), one of the cryptography libraries the verifier may use ([roadmap, phase 1](roadmap.md#phase-1-foundations)). Save it as `drand-seed.mjs` in an empty folder, run `npm install @noble/curves@2.4.0` there, then `node drand-seed.mjs`. It stops with an error if the signature isn't valid.

```js
import { createHash } from 'node:crypto';

import { bls12_381 } from '@noble/curves/bls12-381.js';

const hex = (text) => Buffer.from(text, 'hex');
const sha256 = (...parts) => {
	const hash = createHash('sha256');
	for (const part of parts) hash.update(part);
	return hash.digest();
};

// quicknet's public key and genesis, and round 33562613's signature as drand's relays publish it.
const publicKey = hex(
	'83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a',
);
const genesis = 1692803367;
const signature = hex(
	'b5869af8906262b3ed153a679df8e73005f0b5520943500f7a7ea266bde173f5ffe6adbea3752f3dd2acdf6c0ca90c32',
);

// The poll's closing time, committed value and options.
const closingTime = Date.parse('2026-11-01T00:00:00Z') / 1000;
const committedValue = hex('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f');
const options = ['alice', 'bob', 'carol', 'dave'];

// The first quicknet round whose time is after the closing time.
const round = Math.floor((closingTime - genesis) / 3) + 2;
console.log('round:', round);

// The round's message is the SHA-256 hash of its number as 8 bytes, most significant first.
const roundBytes = Buffer.alloc(8);
roundBytes.writeBigUInt64BE(BigInt(round));
const { shortSignatures } = bls12_381;
const message = shortSignatures.hash(
	sha256(roundBytes),
	'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_',
);
if (!shortSignatures.verify(signature, message, publicKey)) {
	throw new Error('The signature is not valid.');
}

const randomness = sha256(signature);
const seed = sha256(committedValue, randomness);
console.log('commitment:', sha256(committedValue).toString('hex'));
console.log('randomness:', randomness.toString('hex'));
console.log('seed:', seed.toString('hex'));

const lots = new Map(
	options.map((option) => [option, sha256(seed, Buffer.from(option, 'utf8')).toString('hex')]),
);
for (const [option, lot] of lots) console.log(option, lot);
console.log(
	'lot order:',
	options.toSorted((a, b) => (lots.get(a) < lots.get(b) ? -1 : 1)).join(', '),
);
```

## What drand guarantees

- **The operator can't choose the seed.** The committed value is fixed before the poll opens, and the round is published after it closes.
- **drand can't choose it either.** A round has only one valid signature, so not even the whole network could publish another round 33562613. And the network never learns the committed value before it's revealed.
- **What's left to trust** is that no threshold of the network's nodes gave the operator a round before its time, which would let the operator pick a committed value to suit it. That's the trust point "the drand network" ([threat model §5](threat-model.md#5-trust-points)), which replaces trust in the operator alone.
- **It rests on the commitment coming first.** The poll's whole voting period lies between the commitment and the round, and anyone who saw the commitment then can hold the operator to it. From phase 6, the poll log's anchored checkpoints prove the order to everyone.

Even a seed that nobody could choose decides only between options that the ballots and the spec version's rules leave tied.
