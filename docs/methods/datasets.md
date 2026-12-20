# Golden datasets

A golden dataset is a real election's ballots, taken from a public source, that the engine's count is checked against ([glossary](../../GLOSSARY.md)). A spec version names the golden datasets it's checked against in its Golden datasets section, linking each one here as `datasets.md#<id>`, with what it checks and the expected result ([the spec-version template](templates/spec-version.md)). Phase 3's golden tests count them ([roadmap](../roadmap.md#phase-3-tally-engine)).

Each `##` section below is one golden dataset, and the id GitHub gives its heading is its identifier, fixed once a spec version names it ([README](README.md#identifiers)). A spec version's normative sections never change ([README](README.md#what-never-changes)), so neither does what a golden dataset holds once a merged spec version names it: its files, each one its name, size and SHA-256, its conversion and the expected result it records. A change to any of them is a new golden dataset, with a heading of its own, as a different edition of a work is a different reference. Anything else here is corrected in place, such as the URL of a file that moves, a note on the terms of use, or a golden dataset's notes.

None of the files is committed. They run from a few kilobytes to hundreds of megabytes, and some sources' terms don't allow it. A test fetches each file from its source and checks its size and SHA-256 before counting it, so a file that changes fails the test rather than changing what it checks. Each golden dataset says whether its terms let it be redistributed, so that one whose source disappears can be mirrored if they do.

Two of them are also [scenarios](README.md#a-scenario), which the API serves, so their converted ballots are committed there: [Debian's](scenarios/debian-2006.json) in full, and [Alaska's](scenarios/alaska-2022.json) scaled down to one ballot for each 1,000. The ACT's terms don't allow it, and Burlington's and Glasgow's don't clearly allow it. The Senate's do, but its smallest count, the Northern Territory's, has 106,807 ballots, too many for the API's [sandbox](../../GLOSSARY.md), and scaling an STV count down changes its transfers.

Polled Answer never counts an invalid ballot ([ADR 0013](../adr/0013-every-ballot-is-valid-when-accepted.md)). So each golden dataset converts its source's ballots into valid ranked ballots ([ballot types version 1](ballot-types/1.md#ranked)), as the election's official count treated them, and records beside them its informal count: how many of the source's ballots couldn't count. Each option is a candidate, or a pooled write-in or "None of the Above" where the source has one, and its identifier is its name exactly as the source writes it.

Each section opens with the election, what makes it a good test and the voting methods it tests, then gives:

- **Source:** where the ballots come from, and where the source got them;
- **Terms of use:** what the source allows, whether its files may be redistributed, and the credit it asks for;
- **Files:** each file's URL, size and SHA-256;
- **Ballots:** how many count, and the informal count;
- **Conversion:** how the source's ballots become ranked ballots;
- **Expected result:** the result the count is checked against, or where it comes from;
- **Notes**, where it has any: anything more, such as what others find when they count the ballots.

| Golden dataset                                                                          |    Ballots | Voting methods it tests                                          | May be redistributed |
| --------------------------------------------------------------------------------------- | ---------: | ---------------------------------------------------------------- | -------------------- |
| [Burlington mayoral election, 2009](#burlington-mayoral-election-2009)                  |      8,976 | `instant-runoff`, `schulze`, `ranked-pairs`, `copeland`, `borda` | Unclear              |
| [Alaska special general election, 2022](#alaska-special-general-election-2022)          |    188,582 | `instant-runoff`, `schulze`, `ranked-pairs`, `copeland`, `borda` | The ballots only     |
| [Glasgow City Council election, Govan, 2007](#glasgow-city-council-election-govan-2007) |      9,560 | `schulze`, `ranked-pairs`, `copeland`, `borda`                   | Unclear              |
| [Debian Project Leader election, 2006](#debian-project-leader-election-2006)            |        421 | `schulze`, `ranked-pairs`, `copeland`, `borda`                   | Yes                  |
| [Australian Senate election, 2025](#australian-senate-election-2025)                    | 15,871,189 | `au-stv-senate`                                                  | Yes                  |
| [ACT Legislative Assembly election, 2024](#act-legislative-assembly-election-2024)      |    274,023 | `au-act-hare-clark`                                              | No                   |

## Burlington mayoral election, 2009

<!-- The names of PrefLib, its authors and the city's counting software and website. -->
<!-- cspell:ignore PrefLib Mattei OpenSTV Jeffery ChoicePlus burlingtonvotes rangevoting -->

Burlington, Vermont, elected its mayor by instant-runoff on 3 March 2009. Bob Kiss won, though Andy Montroll was the Condorcet winner: for each other candidate, more voters preferred Montroll to that candidate than the other way round. So it tests `instant-runoff` against the city's official count, and `schulze`, `ranked-pairs`, `copeland` and `borda` on ballots whose Condorcet winner instant-runoff didn't elect.

**Source.** PrefLib's copy, the file `00005-00000002.toi` in its [dataset 00005](https://preflib.github.io/PrefLib-Jekyll/dataset/00005), which PrefLib took from rangevoting.org's posting of the city's files. Those files, written for ChoicePlus Pro, the city's counting software, were on burlingtonvotes.org, which is gone, but the Internet Archive keeps their zip, with the official count's reports. In [PrefLib's format](https://preflib.github.io/PrefLib-Jekyll/format), `#` lines name each alternative by number, as `# ALTERNATIVE NAME 1: Bob Kiss`, and each other line, `n: ranking`, stands for `n` ballots that rank the numbered alternatives, most preferred first. Alternatives ranked equally are a group in braces, such as `{1,6}`, which a `.toi` file allows, as it allows a ballot that leaves alternatives unranked.

**Terms of use.** PrefLib gives no licence for its data, though its [data repository](https://github.com/PrefLib/PrefLib-Data) is under the GNU General Public License, version 3. Its [data usage and citation policy](https://preflib.github.io/PrefLib-Jekyll/) says: "We ask that you provide a reference to our website when publishing research based on data gathered here", such as Mattei and Walsh's "PrefLib: A Library of Preference Data" (2013), and asks for each dataset's own citations, which for this one is "Jeffery O'Neill. Open STV. `www.OpenSTV.org`, 2013." The city's zip gives no terms. So it's unclear whether either may be redistributed. Credit: PrefLib and OpenSTV.

**Files.**

| File                                                                                                                                                                                       |   Bytes | SHA-256                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------: | ------------------------------------------------------------------ |
| [`00005-00000002.toi`](https://raw.githubusercontent.com/PrefLib/PrefLib-Data/03f5a88df70668ea0ab30062562fd57bf721d360/datasets/00005%20-%20burlington/00005-00000002.toi), the ballots    |   4,997 | `e229686d5c74152028974f0626172c95b08175fc3660dfd3bfccb096ebc2c1fb` |
| [`2009 Burlington Mayor.zip`](http://web.archive.org/web/20110725112731id_/http://www.burlingtonvotes.org/20090303/2009%20Burlington%20Mayor.zip), the city's files and the official count | 112,180 | `979724d60de0db9909e2e0e92917a663da014741fe11b4e178c45c08fe987a62` |

**Ballots.** The city's count processed 8,984 ballots and called 4 of them invalid: they're blank, and PrefLib's copy leaves them out. Of the other 8,980, 6 have an overvote, marking two candidates at the same ranking, and 4 of those overvote at the first ranking. Converted, 8,976 ballots count, and 8 are informal: the 4 blank ones and the 4 that overvote first.

**Conversion.** The city's [instant-runoff regulations](https://archive.fairvote.org/media/implementation/Burlington%20IRV%20regulations%20final.pdf), in FairVote's copy, say: "If a ballot skips a number, the skipped ranking shall be ignored", and "A ballot that gives two or more candidates the same ranking is exhausted when that ranking is reached, unless only one of the candidates so ranked has advanced to the current round of counting." PrefLib's copy has already closed up skipped rankings, and writes an overvote as a group. So:

1. Each line `n: ranking` gives `n` ballots, ranking the alternatives it names, in order. Each option is the alternative's name in the header: `Bob Kiss`, `Andy Montroll`, `James Simpson`, `Dan Smith`, `Kurt Wright`, and `Write-In`, which pools every write-in, as the official count did.
2. A group resolves as the official count treated it. If the count reached it while more than one of its candidates was continuing, the ballot ends before it. If only one was, the group is that candidate. If none was, the ballot ends before it, as the regulation reads, though no ballot here meets that case. If the count never reached it, the ballot ends before it.
3. A ballot that ends before it ranks any option is informal.

A poll for these ballots has `marked` of `{ "min": 1, "max": "all" }` and `equalRankings` of `false`.

The six groups resolve so:

| PrefLib's ranking                                                                    | Reached                                      | Converted ballot                                            |
| ------------------------------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------------------- |
| `{Bob Kiss, Write-In}`, `Kurt Wright`, `Andy Montroll`, `Dan Smith`, `James Simpson` | In round 1, with both continuing             | Informal                                                    |
| `{Kurt Wright, Write-In}`, `Dan Smith`, `Andy Montroll`, `James Simpson`, `Bob Kiss` | In round 1, with both continuing             | Informal                                                    |
| `{Kurt Wright, Write-In}`, `Andy Montroll`, `Bob Kiss`, `Dan Smith`                  | In round 1, with both continuing             | Informal                                                    |
| `{Kurt Wright, Write-In}`, `Andy Montroll`                                           | In round 1, with both continuing             | Informal                                                    |
| `Andy Montroll`, `Dan Smith`, `{James Simpson, Kurt Wright}`, `Bob Kiss`             | In round 3, with only Kurt Wright continuing | `["Andy Montroll", "Dan Smith", "Kurt Wright", "Bob Kiss"]` |
| `Kurt Wright`, `Dan Smith`, `{Bob Kiss, Andy Montroll}`                              | Never                                        | `["Kurt Wright", "Dan Smith"]`                              |

Each resolves the same way whether a count eliminates candidates one at a time or, as the official count did, several at once.

**Expected result.** The official count, in the report `2009 Burlington Mayor Detail Report.txt` in the city's zip. It eliminated Dan Smith, the write-ins and James Simpson together after round 1, since their defeat was "mathematically inevitable", and elected Bob Kiss:

| Option          | Round 1 | Round 2 | Round 3 |
| --------------- | ------: | ------: | ------: |
| `Kurt Wright`   |   2,951 |   3,294 |   4,061 |
| `Bob Kiss`      |   2,585 |   2,981 |   4,313 |
| `Andy Montroll` |   2,063 |   2,554 |         |
| `Dan Smith`     |   1,306 |         |         |
| `Write-In`      |      36 |         |         |
| `James Simpson` |      35 |         |         |
| Exhausted       |       4 |     151 |     606 |

The converted ballots give every option's total in every round exactly. They give 4 fewer exhausted ballots in each round, 0, 147 and 602, since the 4 that overvote first are informal here. A count that eliminates one candidate at a time takes two more rounds to reach round 2's totals, then round 3's.

**Notes.** [rangevoting.org's analysis](https://rangevoting.org/Burlington.html) gives the head-to-head counts: more voters prefer Andy Montroll to Bob Kiss, 4,067 to 3,477, and to Kurt Wright, 4,597 to 3,668, and prefer Bob Kiss to Kurt Wright, 4,314 to 4,064. PrefLib's file gives the same counts when a group is an equal ranking and an unranked option ranks below every ranked one. Counted that way, the converted ballots give 4,064 to 3,476, 4,597 to 3,664 and 4,313 to 4,061, since they leave out the 4 informal ballots and resolve the other 2 overvotes. Either way, Andy Montroll is the Condorcet winner, so each Condorcet method that ranks an unranked option below every ranked one elects Montroll. Borda's winner depends on how `borda` scores a ballot that ranks only some options, so it comes from the independent implementations that [Glasgow's](#glasgow-city-council-election-govan-2007) expected result names, and the spec version that names this dataset records it.

## Alaska special general election, 2022

<!-- The names of the data's host and author, and an author cited. -->
<!-- cspell:ignore Dataverse Otis Clelland -->

Alaska filled its seat in the US House of Representatives in a special general election on 16 August 2022, the first that Alaska counted by instant-runoff. Mary Peltola won, though Nick Begich was the Condorcet winner. It was a centre squeeze: Begich, whom more voters preferred to each rival than the other way round, had the fewest first preferences, and was eliminated first. So it tests `instant-runoff` against the official count, and `schulze`, `ranked-pairs`, `copeland` and `borda` as Burlington's does.

**Source.** FairVote's copy, the file `Alaska_20220816_USHouse_Special.csv` in Deb Otis's collection [Single winner ranked choice voting CVRs](https://doi.org/10.7910/DVN/AMK8PJ) on Harvard Dataverse, at version 25.0. It's comma-separated text with a header row and one row per ballot, whose columns are `ballotID`, `ballot_type`, `countingGroup`, `district`, `districtType`, `precinct`, `precinctPortion`, `votingLocation`, and `rank1` to `rank4`. Each rank holds a candidate's name as the Alaska Division of Elections writes it, `Write-in`, `skipped` or `overvote`. It comes from the Division's cast vote record, a Dominion Democracy Suite export in JSON, which the Division's site still lists but refuses to send to scripts. The Internet Archive keeps a copy.

**Terms of use.** Dataverse gives the collection's licence as "[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)", so its files may be redistributed, and need no credit. The Division gives no licence for its cast vote record or its report, so only the collection's file may be redistributed. Credit, though it isn't required: Deb Otis, FairVote.

**Files.**

| File                                                                                                                                                                                           |      Bytes | SHA-256                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------: | ------------------------------------------------------------------ |
| [`Alaska_20220816_USHouse_Special.csv`](https://dataverse.harvard.edu/api/access/datafile/11593054?format=original), the ballots                                                               | 39,540,164 | `13b978613a42355dc79feee79af1b3ad20b7bd81a5271e2050b0a6e06f62a851` |
| [`CVR_Export_20220908084311.zip`](http://web.archive.org/web/20220909051114id_/https://www.elections.alaska.gov/results/22SSPG/CVR_Export_20220908084311.zip), the Division's cast vote record |  6,512,608 | `3d9ea12a0fa12064028057e02ad855ad63d349ccfb3b031afcdeb2eebfd1beab` |
| [`RcvDetailedReport.pdf`](http://web.archive.org/web/20220903003548id_/https://www.elections.alaska.gov/results/22SSPG/RcvDetailedReport.pdf), the official count                              |    228,079 | `7bf3289ab8493819b552a13238083ae43e7e7c518811c260c1579d0cc886ecb7` |

**Ballots.** 192,289 rows, one per ballot. Converted, 188,582 count, and 3,707 are informal: the official count's 3,412 blanks, which are 2,777 ballots that mark nothing and 635 that reach no candidate, and its 295 overvotes in round 1.

**Conversion.** Alaska's statute, [AS 15.15.350](https://www.akleg.gov/basis/statutes.asp#15.15.350), and the tabulator's options in the official report, "Exclude unresolved write-ins: True" and "Handling skip rankings: Exhausted on Two or More Ranks Skipped", give these rules, which reproduce the official count exactly:

1. Read `rank1` to `rank4` in order. A candidate's name that hasn't been read yet is ranked next.
2. `skipped`, or a name already read, is a skipped ranking, and two skipped rankings in a row end the ballot.
3. `overvote` ends the ballot.
4. `Write-in` is a candidate defeated before round 1, since the count excluded unresolved write-ins. It's passed over, and isn't a skipped ranking, so it ends a run of skipped rankings, but a second `Write-in` is a name already read.
5. A ballot that ends before it ranks any option is informal.

Each option is a candidate's name as the file writes it: `Begich, Nick`, `Palin, Sarah` and `Peltola, Mary S.`. A poll for these ballots has `marked` of `{ "min": 1, "max": "all" }` and `equalRankings` of `false`.

**Expected result.** The official count, in the Division's RCV Detailed Report, tabulated on 2 September 2022, which elected Mary Peltola:

| Option             | Round 1 | Round 2 |
| ------------------ | ------: | ------: |
| `Peltola, Mary S.` |  75,799 |  91,266 |
| `Palin, Sarah`     |  58,973 |  86,026 |
| `Begich, Nick`     |  53,810 |         |
| Blanks             |   3,412 |   3,412 |
| Exhausted          |       0 |  11,243 |
| Overvotes          |     295 |     342 |

The converted ballots give every option's total in both rounds exactly. Round 2's 47 new overvotes are ballots whose next ranking after Begich is an overvote. Converted, they end at Begich, so 11,290 converted ballots are exhausted in round 2.

**Notes.** [Horowitz (2026)](https://arxiv.org/abs/2610.36494) finds that the statute, read literally, counts 29 of these ballots differently, all for how they treat a repeated candidate, which would make the final margin 5,233 rather than the official 5,240. This golden dataset follows the official count.

[Clelland (2023)](https://arxiv.org/abs/2303.00108) gives the head-to-head counts: more voters prefer Nick Begich to Sarah Palin, 101,217 to 63,618, and to Mary Peltola, 87,859 to 79,451, and prefer Peltola to Palin, 91,266 to 86,026. The converted ballots give the same counts when an unranked option ranks below every ranked one. So Nick Begich is the Condorcet winner, and each Condorcet method that ranks an unranked option below every ranked one elects Begich. Borda's winner depends on how `borda` scores a ballot that ranks only some options, so it comes from the independent implementations that [Glasgow's](#glasgow-city-council-election-govan-2007) expected result names, and the spec version that names this dataset records it.

## Glasgow City Council election, Govan, 2007

<!-- PrefLib's library. -->
<!-- cspell:ignore preflibtools -->

Govan, one of the districts that elect Glasgow City Council, filled four seats by STV in May 2007. Counted as an election of one, its ballots have no Condorcet winner. Ranking an unranked option below every ranked one, more voters prefer Stephen Dornan to John Flanagan, 2,992 to 2,390, John Flanagan to Allison Hunter, 3,654 to 3,568, and Allison Hunter to Stephen Dornan, 3,578 to 3,557, and each of the three beats every other candidate. So it tests how `schulze`, `ranked-pairs`, `copeland` and `borda` elect one option from a cycle. It doesn't test STV, since Govan's own count filled four seats.

**Source.** PrefLib's copy, the file `00008-00000009.soi` in its [dataset 00008](https://preflib.github.io/PrefLib-Jekyll/dataset/00008), which Jeffrey O'Neill gave PrefLib from OpenSTV. It's in PrefLib's format, as Burlington's is, and a `.soi` file has no groups: each ballot ranks some of the candidates, one at each ranking.

**Terms of use.** As for Burlington's file: PrefLib gives no licence beyond its data repository's GNU General Public License, version 3, and asks for a citation of PrefLib and of "Jeffery O'Neill. Open STV. `www.OpenSTV.org`, 2013." So it's unclear whether it may be redistributed. Credit: PrefLib and OpenSTV.

**Files.**

| File                                                                                                                                                                                 |  Bytes | SHA-256                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -----: | ------------------------------------------------------------------ |
| [`00008-00000009.soi`](https://raw.githubusercontent.com/PrefLib/PrefLib-Data/03f5a88df70668ea0ab30062562fd57bf721d360/datasets/00008%20-%20glasgow/00008-00000009.soi), the ballots | 34,120 | `7cea7f2974be40117114b9063ced11a727343e89034fdee0f26395ad34f237da` |

**Ballots.** 9,560, as 2,306 distinct rankings, and all of them count. 369 rank all 11 candidates. Heriot-Watt University's [record of Govan's count](https://www.macs.hw.ac.uk/~denis/stv_elections/SC2007/Glasgow/Govan/index.html) gives 9,815 ballots, of which 9,560 were valid, so 255 are informal, and its first preferences are the file's.

**Conversion.**

1. Each line `n: ranking` gives `n` ballots, ranking the alternatives it names, in order. None has a group or ranks a candidate twice.
2. Each option is the alternative's name in the header, such as `Stephen Dornan`.

A poll for these ballots has `marked` of `{ "min": 1, "max": "all" }` and `equalRankings` of `false`.

**Expected result.** PrefLib publishes no results, and Govan's own count filled four seats. So the expected result comes from two independent implementations, which must agree: [pref_voting](https://github.com/voting-tools/pref_voting) and Julien Boudry's [Condorcet](https://github.com/julien-boudry/Condorcet), both under the MIT licence, each set to follow the spec version that names this dataset, which records each one's release and settings. The result turns on rules that the voting methods, and the implementations' settings, choose differently:

- **Winning votes or margins.** Schulze and Ranked Pairs each elect a different option when they compare defeats by winning votes than when they compare them by margins.
- **How an unranked option counts.** Ignoring it, rather than ranking it below every ranked one, gives the ballots a Condorcet winner. pref_voting ignores it by default, and ranks it below every ranked one only after `use_extended_strict_preference()`.
- **Copeland's tie.** Stephen Dornan, John Flanagan and Allison Hunter each beat 9 of the other 10 candidates, so Copeland's rule for a tie decides.
- **Borda's scores** for a ballot that ranks only some options.

PrefLib's own library, preflibtools, isn't a source: its `copeland_winner` adds up each option's head-to-head margins, which isn't Copeland's rule.

## Debian Project Leader election, 2006

Debian's developers elected their project leader in April 2006, ranking seven candidates and "None of the Above". A ballot could rank options equally and leave options unranked. Counted as Debian counts, with an unranked option below every ranked one, Anthony Towns beats every other option, and Debian elected Towns. Ignoring unranked options instead gives another Condorcet winner. So it tests `schulze`, `ranked-pairs`, `copeland` and `borda` on ballots with equal rankings and unranked options.

**Source.** Debian's tally sheet, `vote_002_tally.txt`, from [the election's page](https://www.debian.org/vote/2006/vote_002). After a header that lists the options in order, each line `V: marks hash` is one ballot. Its marks are a character for each option, in that order: the option's rank, from `1`, or `-` when the ballot leaves it unranked. Options with the same rank are ranked equally. The hash lets each voter find their own ballot. PrefLib's copy of the election, `00002-00000004.soi`, breaks every equal ranking, which makes Steve McIntyre the Condorcet winner, so it isn't used.

**Terms of use.** Debian's [licence page](https://www.debian.org/license) says that its pages from before 25 January 2012 "may be distributed only subject to the terms and conditions set forth in the Open Publication License, Draft v1.0 or later". So the tally sheet may be redistributed on those terms. Credit: the Debian project.

**Files.**

| File                                                                                     |  Bytes | SHA-256                                                            |
| ---------------------------------------------------------------------------------------- | -----: | ------------------------------------------------------------------ |
| [`vote_002_tally.txt`](https://www.debian.org/vote/2006/vote_002_tally.txt), the ballots | 20,754 | `69d46f782c74c330cac37649b0caadfbf44dfe935956cae060268c687c554637` |

**Ballots.** 421, the "Total unique votes cast" on the election's page, and all of them count, since each ranks at least one option. 158 rank some options equally, and 294 rank all 8.

**Conversion.**

1. Each `V:` line gives one ballot, ranking its options in order of rank, lowest first. Options that share a rank are a group, and an option alone at its rank is ranked on its own. An option marked `-` isn't marked.
2. Each option is its name in the header: `Jeroen van Wolffelaar`, `Ari Pollak`, `Steve McIntyre`, `Anthony Towns`, `Andreas Schuldei`, `Jonathan aka Ted Walther`, `Bill Allombert` and `None of the Above`.
3. A line that marks no option would be informal, but none does.

A poll for these ballots has `marked` of `{ "min": 1, "max": "all" }` and `equalRankings` of `true`.

**Expected result.** Debian elected Anthony Towns, counting by Appendix A.6 of its [constitution, version 1.2](https://www.debian.org/devel/constitution.1.2). It ranks an unranked option below every ranked one, and drops each option that doesn't beat the default option, None of the Above, which dropped Ari Pollak and Jonathan Walther. It then drops the weakest defeats among the options in the Schwartz set, by winning votes, until none is left, and elects from the Schwartz set, which is Schulze's method by winning votes. The tally sheet gives exactly the head-to-head counts on the election's page, and in them Anthony Towns beats every other option. So each Condorcet method that ranks an unranked option below every ranked one elects Towns, whether or not it drops the two first. Borda's winner comes from the independent implementations, as Glasgow's does.

## Australian Senate election, 2025

<!-- The AEC's file and column names, and a candidate's name. -->
<!-- cspell:ignore formalpreferences GivenNm CHIVERS -->

Australia's federal election of 3 May 2025 filled 40 Senate seats, six for each state and two for each territory, by STV under the Senate's rules. Each state's and territory's ballots, with the AEC's official distribution of preferences, test `au-stv-senate`. New South Wales, the largest, with 4,986,832 ballots, sets phase 3's [performance target](../../CONTRIBUTING.md#the-largest-senate-state), and the Northern Territory, the smallest, with 106,807 ballots and 24 counts, is the first that phase 3's golden tests count.

**Source.** The AEC's Tally Room, whose [Senate downloads](https://results.aec.gov.au/31496/Website/SenateDownloadsMenu-31496-Csv.htm) for the election, event 31496, say "These results are final."

Each formal-preference zip holds one file, `aec-senate-formalpreferences-31496-<state>.csv`, in UTF-8 with no byte order mark and with CRLF line endings: a header row, then a row for each formal ballot paper.

- The first six columns are `State`, `Division`, `Vote Collection Point Name`, `Vote Collection Point ID`, `Batch No` and `Paper No`, though the header writes the last three with a space before each.
- Then a column for each group above the line, in ballot-paper order, named by the group's letter and name, as `A:Sustainable Australia Party - Universal Basic Income`. A name can be empty, as `B:` is in NSW, or hold a comma, as Tasmania's `L:Shooters, Fishers and Farmers Party` does, which the header quotes. So the files need a CSV parser.
- Then a column for each candidate below the line, in ballot-paper order, named by the group's letter and the candidate's name, as `A:CHIVERS Ian`, with `UG:` for a candidate in no group.
- Each field below the header is the number written in that box, a positive integer, or empty when the box was left blank. A row leaves off its trailing empty fields.

A row holds its paper's marks as they were written. A paper can be marked both above and below the line, as 4,323 of the Northern Territory's are, and can repeat or skip numbers. The AEC's formality rules decided which papers are formal, but they aren't applied to the marks, so the conversion applies them.

**Terms of use.** The AEC's [copyright page](https://www.aec.gov.au/footer/Copyright.htm) says: "Unless otherwise noted, the AEC has applied the Creative Commons Attribution 4.0 International Licence (Licence) to all material on this website", apart from its coat of arms, logos and maps and material from third parties, and a use of it "must not assert or imply any connection with, or endorsement by, the AEC". So the files may be redistributed under CC BY 4.0. Credit: the AEC, as "© Commonwealth of Australia".

**Files.**

| File                                                                                                                                                         |      Bytes | SHA-256                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------: | ------------------------------------------------------------------ |
| [`aec-senate-formalpreferences-31496-NSW.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-NSW.zip)                 | 41,830,246 | `0ad82e3067c0eddfdfa7df9dfc82b370d217c393f48b8c323006f936324396b0` |
| [`aec-senate-formalpreferences-31496-VIC.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-VIC.zip)                 | 34,306,757 | `71cfd2168dc8295dfd33a19e321c2fe2d96edfb229d16a002e30e9d23e67aeca` |
| [`aec-senate-formalpreferences-31496-QLD.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-QLD.zip)                 | 28,575,574 | `0a25d5015b7dbfcb05e3140c8a890a96aa323e1fce6c34596a384d6d87471c90` |
| [`aec-senate-formalpreferences-31496-WA.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-WA.zip)                   | 13,967,111 | `c8ce58e7bedcb2c0e26308adf871cc7d3d9c4cbe986b5105e4f59472f0947846` |
| [`aec-senate-formalpreferences-31496-SA.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-SA.zip)                   | 10,106,248 | `f33526464953681e00cb99d1378dce5408db3962511d2f033952033d35983168` |
| [`aec-senate-formalpreferences-31496-TAS.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-TAS.zip)                 |  3,717,829 | `704b67fa2b754866086c6151694623069ce74364e3473aa1c2fd5fa812545523` |
| [`aec-senate-formalpreferences-31496-ACT.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-ACT.zip)                 |  2,013,634 | `320b42fd26a45d8719efc9c54c5cc9f3d8b4370d95365b109fd2087beff1c28a` |
| [`aec-senate-formalpreferences-31496-NT.zip`](https://results.aec.gov.au/31496/Website/External/aec-senate-formalpreferences-31496-NT.zip)                   |    783,339 | `00526d34f8dd598c8453db2136de38117513b345ecadd982ce1ad1a60cc1d4fc` |
| [`SenateDopDownload-31496.zip`](https://results.aec.gov.au/31496/Website/External/SenateDopDownload-31496.zip), the distributions of preferences             |    543,243 | `a86b591b422218fd9b2f43f4adcf061007b731f0d740a614e1cfa3cf64392b1e` |
| [`SenateInformalByStateDownload-31496.csv`](https://results.aec.gov.au/31496/Website/Downloads/SenateInformalByStateDownload-31496.csv), the informal counts |        754 | `f2f356b903cb1f7f03078162cdabf93244c03e099f49ff2a44c07a62f7cfb7c0` |

**Ballots.** Each state's or territory's file has a row for each formal ballot, and their number matches both the AEC's formal votes and its distribution's `Total Formal Papers`. The informal counts are from `SenateInformalByStateDownload-31496.csv`. A CSV's size is its size once unzipped, and the counts are the counts in its distribution of preferences.

| State or territory | Seats |    Ballots | Informal |     CSV bytes | Counts |
| ------------------ | ----: | ---------: | -------: | ------------: | -----: |
| NSW                |     6 |  4,986,832 |  232,509 |   324,178,916 |    249 |
| VIC                |     6 |  4,101,762 |  130,300 |   269,933,804 |    289 |
| QLD                |     6 |  3,224,436 |  101,604 |   213,061,555 |    243 |
| WA                 |     6 |  1,622,016 |   43,331 |   101,052,928 |    169 |
| SA                 |     6 |  1,164,072 |   38,042 |    70,791,382 |    136 |
| TAS                |     6 |    371,790 |   12,670 |    23,418,716 |    127 |
| ACT                |     2 |    293,474 |    5,263 |    15,760,053 |     22 |
| NT                 |     2 |    106,807 |    3,586 |     5,935,982 |     24 |
| All                |    40 | 15,871,189 |  567,305 | 1,024,133,336 |        |

**Conversion.** Each row's marks become a ranked ballot by [Senate ballot papers](specs/au-stv-senate/1.md#senate-ballot-papers), in `au-stv-senate`'s spec version 1. The paper's squares above the line are the group columns, in the file's order, and its squares below the line are the candidate columns, in the file's order. Each candidate is in the group that its column's code, before the colon, names, or in none for `UG`. Each option is a candidate's column name, such as `A:CHIVERS Ian`. Every row is formal, so each gives a ballot. A poll for each state or territory has its candidates as options, and sets `marked` to `{ "min": 1, "max": "all" }`.

**Expected result.** Each state's or territory's distribution of preferences, `SenateStateDOPDownload-31496-<state>.csv` in `SenateDopDownload-31496.zip`. It's comma-separated text, like the formal preferences, whose header row names the columns `State`, `No Of Vacancies`, `Total Formal Papers`, `Quota`, `Count`, `Ballot Position`, `Ticket`, `Surname`, `GivenNm`, `Papers`, `VoteTransferred`, `ProgressiveVoteTotal`, `Transfer Value`, `Status`, `Changed`, `Order Elected` and `Comment`.

- Each count has a row for each candidate, giving the papers and votes it gains or loses at that count and its running total, as well as a row for exhausted votes, at `Ballot Position` 1001 with `Surname` `Exhausted`, and a row for the votes gained or lost by rounding, at 1002 with `Surname` `Gain/Loss`.
- `Transfer Value` is written to 27 decimal places, of which only the first 15 are ever other than 0, as in `0.042054566001183000000000000`.
- `Status` is `Elected` or `Excluded` once a candidate is, and `Changed` is `True` at the count where that happens. `Comment` says what the count did.
- No count excludes more than one candidate.

[ConcreteSTV](https://github.com/AndrewConway/ConcreteSTV), under the GNU Affero General Public License, version 3, aims to match the AEC's counts exactly, emulating the AEC's known bugs, and its tests compare its counts with the AEC's for every Senate election from 2013 to 2025. Where the AEC's practice departs from the Commonwealth Electoral Act, `au-stv-senate`'s spec version says which it follows. Where it follows the Act, its Golden datasets section names the counts at which the AEC's distribution isn't the expected result, and gives the expected result at those counts, such as ConcreteSTV's count under its rules for the Act.

## ACT Legislative Assembly election, 2024

<!-- The names of the ACT's districts and of Elections ACT's files' columns. -->
<!-- cspell:ignore Brindabella Ginninderra Yerrabi ecode pcode ccode pindex rcand -->

The ACT elected its Legislative Assembly by Hare-Clark on 19 October 2024, filling five seats in each of its five districts, which Elections ACT calls electorates. Each district's ballots, with Elections ACT's official distribution of preferences, test `au-act-hare-clark`, one of the voting methods phase 2 specifies later, in 1d.

**Source.** Elections ACT's [ballot paper preference data](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/ballot-paper-preference-data) for the election, which its [data description](https://www.elections.act.gov.au/__data/assets/pdf_file/0009/2603169/DataDescriptions.pdf) explains. It holds the paper ballots and the electronic ones, whose batch numbers end in `000`.

**Terms of use.** Elections ACT's [copyright page](https://www.elections.act.gov.au/about-the-commission/copyright) says: "You may download, display, print, copy and distribute any material on this website, in unaltered form only unless otherwise specified, for your personal use, educational use or for non-commercial use within your organisation provided the copyright to such material is attributed to the ACT Electoral Commission." Anything else needs its permission, so the files may not be redistributed. Credit: the ACT Electoral Commission.

**Files.**

| File                                                                                                                   |      Bytes | SHA-256                                                            |
| ---------------------------------------------------------------------------------------------------------------------- | ---------: | ------------------------------------------------------------------ |
| [`BrindabellaTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0005/2603156/BrindabellaTotal.txt)   | 10,291,076 | `994e99de7bc7044cf367b9c048fc58496ccfefd4a6e9d86fd037e66f5a1dc78b` |
| [`GinninderraTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0008/2603159/GinninderraTotal.txt)   | 10,968,133 | `2998ed00716043db2d0bf4767363c64b0136791a8baf7c462653eca5e83530ee` |
| [`KurrajongTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0019/2603161/KurrajongTotal.txt)       | 10,767,415 | `16f579bde73cad40dfd88ba2d58fb3005c6b4dba6fe5721a589c116adc209dd6` |
| [`MurrumbidgeeTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0020/2603162/MurrumbidgeeTotal.txt) | 11,014,424 | `5151cc15f7c0914ff0486ad4b0212b14aa1f90876275981e9d20cc0026569cc0` |
| [`YerrabiTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0020/2610704/YerrabiTotal.txt)           |  9,370,234 | `1d30d40b9550cc563ddf5bfdf83b1e26bc4c0c915f90760fca6495da33312aa2` |
| [`candidates.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0006/2603157/candidates.txt)               |      3,667 | `5ef9b69c403ed8ab2989bd955a0545e2c6abee573d813c6fc01356e8798dbd9f` |

The official distributions of preferences are spreadsheets on its [distribution of preferences page](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024). Table 1 of each district counts ballot papers, and table 2 counts votes.

| File                                                                                                                                                                                     |  Bytes | SHA-256                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -----: | ------------------------------------------------------------------ |
| [`table1_Brindabella-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table1_Brindabella-FINAL.xlsx)   | 20,804 | `9c490eefc431df6a960d554bfe34a43ebf1ca58be55794d648edea0bbebb0d5e` |
| [`table2_Brindabella-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table2_Brindabella-FINAL.xlsx)   | 23,205 | `d36ba5f588bb81bd253b603b5d9c13b2ad5032110004698c83636ab9f36deedb` |
| [`table1_Ginninderra-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table1_Ginninderra-FINAL.xlsx)   | 26,735 | `7ee0fdd9368f4e2f5fbb137e229bbf0a1f16ad5f12f7e9d0beb206ad06488871` |
| [`table2_Ginninderra-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table2_Ginninderra-FINAL.xlsx)   | 30,770 | `330547c75ca249754b4cf11cd9f9ea839050c1b6f250bed36451a277f5168b69` |
| [`table1_Kurrajong-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table1_Kurrajong-FINAL.xlsx)       | 32,179 | `786cfac045b6493305b0f638f0338c25723cfab8bcc162bfd070f3de386624fd` |
| [`table2_Kurrajong-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table2_Kurrajong-FINAL.xlsx)       | 41,724 | `7d9953f66712efb5059a79ed88a1e349b15b5067b9f4901684ba53da9f9a4531` |
| [`table1_Murrumbidgee-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table1_Murrumbidgee-FINAL.xlsx) | 20,885 | `9dcd2450b7dea4343545ba0a9997fe7837d6e578dc5f209558fbf9f88d7e75e4` |
| [`table2_murrumbidgee-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table2_murrumbidgee-FINAL.xlsx) | 23,149 | `e928d672b7cee49fc895114cf274df6ad66f5998d1f7f6b3f1bda97ccea111f4` |
| [`table1_Yerrabi-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table1_Yerrabi-FINAL.xlsx)           | 23,331 | `3fdad83521d4a72f7f9668e888e503bc37ee2a5a13199cedb14be0df0624e0a6` |
| [`table2_Yerrabi-FINAL.xlsx`](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024/table2_Yerrabi-FINAL.xlsx)           | 25,849 | `9c20dc5a869d2fc9b6dae630b36ab454e2b4771dd88380ef21eef8b031d31dab` |

**Ballots.** Every ballot in the files is formal. Each district's count matches both the formal votes in Elections ACT's [2024 results](https://www.elections.act.gov.au/elections_and_voting/past_act_legislative_assembly_elections/2024-election/2024-election-results) and the total papers counted at count 1 in its table 1. The informal counts are from the same results.

| District     | Seats | Ballots | Informal |
| ------------ | ----: | ------: | -------: |
| Brindabella  |     5 |  58,246 |    1,416 |
| Ginninderra  |     5 |  56,052 |    1,156 |
| Kurrajong    |     5 |  48,922 |      750 |
| Murrumbidgee |     5 |  55,849 |      930 |
| Yerrabi      |     5 |  54,954 |    1,095 |
| All          |    25 | 274,023 |    5,347 |

**Conversion.** Each district's file is comma-separated text with a header row, `batch,pindex,pref,pcode,ccode,rcand`, and a row for each preference on each ballot paper. Elections ACT has already cut each paper at its first missing or repeated number, so:

1. The rows that share a `batch` and a `pindex` are one ballot, ranking a candidate for each row, in the order of `pref`, from 1.
2. A row's candidate is the one that `candidates.txt` gives for the district's `ecode`, the row's `pcode` and its `ccode`, named by its `cname`, such as `MORRIS, Deborah`. The districts' codes are 1 Brindabella, 2 Ginninderra, 3 Kurrajong, 4 Murrumbidgee and 5 Yerrabi.

`rcand`, the candidate's place on that paper's Robson rotation, doesn't change the ballot. A poll for these ballots has `marked` of `{ "min": 1, "max": "all" }` and `equalRankings` of `false`.

**Expected result.** Each district's final distribution of preferences, dated 26 October 2024: table 1's papers and table 2's votes, at every count.

[ConcreteSTV](https://github.com/AndrewConway/ConcreteSTV), under the GNU Affero General Public License, version 3, gives the `ACT2021` rules as the ones Elections ACT used for its 2024 count, so it can check `au-act-hare-clark`'s count independently.
