# Condorcet

A Condorcet method compares the options two at a time. For each two options, it asks whether more ballots rank one above the other or the other way round, and the one that more ballots rank higher wins that comparison. An option that wins every comparison is the [Condorcet winner](../criteria.md#condorcet-winner-criterion), and every Condorcet method elects it when there is one. So an option that more voters prefer to each rival than the other way round wins, even when it's few voters' first choice, as a compromise between two larger camps often is.

There isn't always a Condorcet winner, because the comparisons can go round in a cycle. Suppose three voters rank `A` above `B` above `C`, `B` above `C` above `A`, and `C` above `A` above `B`. Two of the three prefer `A` to `B`, two prefer `B` to `C`, and two prefer `C` to `A`, so each option loses one comparison, though every voter's own ranking is consistent. A cycle like this needs no unusual voters, only groups whose rankings pull different ways. The Condorcet methods differ in what they do then: each has its own way to break a cycle and still elect one option.

## Voting methods

- **[Schulze](../specs/schulze/1.md):** it settles a cycle by how strongly each option's chains of wins reach the others.
- **[Ranked Pairs](../specs/ranked-pairs/1.md):** it settles a cycle by keeping the strongest wins, and setting aside any that would close a cycle among them.
- **[Copeland](../specs/copeland/1.md):** it looks only at how many comparisons each option wins, not by how much, so a cycle often leaves options tied.

## Further reading

- [Zwicker (2016)](../references.md#zwicker-2016) introduces the Condorcet winner, why it can fail to exist, and the voting methods that elect it when it does.
- [Pacuit (2019)](../references.md#pacuit-2019) describes the main voting methods, the Condorcet methods among them, and the paradoxes that tell them apart.
