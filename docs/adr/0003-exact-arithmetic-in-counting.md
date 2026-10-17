---
status: accepted
---

# Exact arithmetic in counting

The tally engine never uses floating-point numbers for vote quantities. It uses integers and exact fractions built on BigInt. Where a voting method's official rules specify their own precision (Meek STV, for example, is normally defined to a fixed number of decimal places because exact fractions grow without limit), the engine applies that rounding explicitly as part of the method. Floating point would let two correct implementations disagree in the last decimal place, and in a close count that can change the winner, which breaks the promise that anyone can recompute a poll's result and get the same one.
