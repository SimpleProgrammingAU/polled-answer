---
status: accepted
---

# The API takes any option identifier that ballot types version 1 allows, in I-JSON bodies

Ballot types version 1 lets an option's identifier be any string that isn't empty, and it never changes (ADR 0012), so `__proto__`, `constructor` and `prototype` are identifiers too. A scored or graded ballot names its options as member names, and a trace's maps are keyed by them. The API accepts every such identifier, in the sandbox and in polls, and parses JSON bodies with a parser of its own, which keeps an object's member named `__proto__` as the object's own, where Fastify's refuses the body.

Every request body is I-JSON ([RFC 7493](https://www.rfc-editor.org/rfc/rfc7493)). A body that repeats a member name in an object, or holds a string with a lone surrogate, is an `invalid_request` whose `details` point at it. `JSON.parse` keeps only the last of an object's members that share a name, so a scored ballot that names an option twice, which ballot types version 1 calls invalid, would be accepted as one that names it once. Every record is canonicalised with RFC 8785 (ADR 0006), which takes I-JSON. And a lone surrogate has no UTF-8 form, so no lot can be drawn for an option named with one (tie-break framework version 1).

ADR 0018 amends this for the sandbox, which takes an identifier of up to 100 characters, whatever they are.

## Considered Options

- **Refusing `__proto__`, `constructor` and `prototype` when a poll is created**: rejected. It would be a rule of the API's own on top of ballot types version 1, which another implementation wouldn't know, and only Fastify's parser needed it: the engine and trace schema v1 already handle these identifiers.
- **Refusing a repeated name only in ballots**: rejected. Any body can become a record, which canonical JSON can't write if it repeats a name, and one rule for every body is simpler than knowing which bodies hold ballots.
- **A JSON parser from npm that reports repeated names**: rejected. A scan of the text once `JSON.parse` has accepted it needs no dependency, and leaves the parsing to `JSON.parse`.

## Consequences

- From 1.0.0, refusing such an identifier would break a client, so the API takes every one for as long as `/v1` lasts. Accepting a body that isn't I-JSON wouldn't break one, but a record holding it couldn't be canonicalised (ADR 0006), so that rule holds as long.
- Code that builds a map keyed by option identifier uses `Object.fromEntries` or a `Map`, never assignment, which would set the object's prototype for `__proto__`, as the schemas package's `ByOption` type says.
- The scan adds to `JSON.parse` a cost that grows with the body: about 41 ms for each megabyte, measured on 2026-12-18 at commit `4570106` on a development workstation (an i5-9600KF with 32 GB).
