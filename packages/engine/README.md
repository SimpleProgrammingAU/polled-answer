# @polledanswer/engine

The tally engine: it counts a poll's ballots under its voting method and explains every step it takes in a trace. It is pure, deterministic and exact, so the same ballots and rules give the same result on any machine ([ADR 0003](../../docs/adr/0003-exact-arithmetic-in-counting.md)).

The first voting methods arrive in phase 3 of the [roadmap](../../docs/roadmap.md).
