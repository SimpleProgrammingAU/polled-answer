# Positional voting

In positional voting, a ballot ranks the options, and each option scores points for its place on each ballot, with more points for a higher place. The option with the most points wins. Every place counts, not just first, so an option that many voters rank fairly high can win, even over an option that most voters rank first: it elects a compromise that takes every voter's lower places into account. The same thing gives a voter a reason to rank insincerely: ranking their favourite's strongest rival lower than they sincerely would takes points from the rival. The voting methods in the family differ in how many points each place is worth.

[Plurality](../specs/plurality/1.md) can be read the same way, as 1 point for first place and none for any other ([Zwicker, 2016, p. 37](../references.md#zwicker-2016)). It's in a family of its own here, [plurality voting](plurality.md), since its ballots mark only the options their voters support, without ranking them.

## Voting methods

- **[Borda count](../specs/borda/1.md):** each place is worth the same number of points more than the place below it.

## Further reading

- [Zwicker (2016)](../references.md#zwicker-2016) defines the scoring rules, Borda's among them, and compares Borda's idea with Condorcet's.
- [Pacuit (2019)](../references.md#pacuit-2019) describes the Borda count beside the other main voting methods, and the paradoxes that tell them apart.
- [Terzopoulou and Endriss (2021)](../references.md#terzopoulou-and-endriss-2021) compare the ways the Borda count can score a ballot that ranks only some options.
