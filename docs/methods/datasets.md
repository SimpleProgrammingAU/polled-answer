# Golden datasets

A golden dataset is a real election's ballots, taken from a public source, that the engine's count is checked against ([glossary](../../GLOSSARY.md)). A spec version names the golden datasets it's checked against in its Golden datasets section, linking each one here as `datasets.md#<id>`, with what it checks and the expected result ([the spec-version template](templates/spec-version.md)). Phase 3's golden tests count them ([roadmap](../roadmap.md#phase-3-tally-engine)).

Each `##` section below is one golden dataset, and the id GitHub gives its heading is its identifier ([README](README.md#identifiers)). A spec version's normative sections never change ([README](README.md#what-never-changes)), so neither does what a golden dataset holds once it's here: its files, its conversion and the expected result it records. A change to any of them is a new golden dataset, with a heading of its own, as a different edition of a work is a different reference. Anything else here is corrected in place, such as a URL that moves or a note on the terms of use.

None of the files is committed. They run from a few kilobytes to hundreds of megabytes, and some sources' terms don't allow it. A test fetches each file from its source and checks its size and SHA-256 before counting it, so a file that changes fails the test rather than changing what it checks. Each golden dataset says whether its terms let it be redistributed, so that one whose source disappears can be mirrored if they do.

Polled Answer never counts an invalid ballot ([ADR 0013](../adr/0013-every-ballot-is-valid-when-accepted.md)). So each golden dataset converts its source's ballots into valid ranked ballots ([ballot types version 1](ballot-types/1.md#ranked)), as the election's official rules treated them, and records beside them its informal count: how many of the source's ballots couldn't count. Each option is a candidate, and its identifier is the candidate's name exactly as the source writes it.

Each section opens with the election, what makes it a good test and the voting methods it tests, then gives:

- **Source:** where the ballots come from, and where the source got them;
- **Terms of use:** what the source allows, whether its files may be redistributed, and the credit it asks for;
- **Files:** each file's URL, size and SHA-256;
- **Ballots:** how many count, and the informal count;
- **Conversion:** how the source's ballots become ranked ballots;
- **Expected result:** the result the count is checked against, or where it comes from.

| Golden dataset                                                                     | Ballots | Voting methods it tests | May be redistributed |
| ---------------------------------------------------------------------------------- | ------: | ----------------------- | -------------------- |
| [ACT Legislative Assembly election, 2024](#act-legislative-assembly-election-2024) | 274,023 | `au-act-hare-clark`     | No                   |

## ACT Legislative Assembly election, 2024

<!-- The names of Elections ACT's electorates and of its files' columns. -->
<!-- cspell:ignore Brindabella Ginninderra Yerrabi ecode pcode ccode pindex rcand -->

The ACT elected its Legislative Assembly by Hare-Clark on 19 October 2024, five members in each of its five electorates. Each electorate's ballots, with Elections ACT's official distribution of preferences, test `au-act-hare-clark`, one of the voting methods phase 2 specifies later, in 1d.

**Source.** Elections ACT's [ballot paper preference data](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/ballot-paper-preference-data) for the election, which its [data description](https://www.elections.act.gov.au/__data/assets/pdf_file/0009/2603169/DataDescriptions.pdf) explains. It holds the paper ballots and the electronic ones, whose batch numbers end in `000`.

**Terms of use.** Elections ACT's [copyright page](https://www.elections.act.gov.au/about-the-commission/copyright) says: "You may download, display, print, copy and distribute any material on this website, in unaltered form only unless otherwise specified, for your personal use, educational use or for non-commercial use within your organisation provided the copyright to such material is attributed to the ACT Electoral Commission." Anything else needs its permission, so the files may not be redistributed. Credit: the ACT Electoral Commission.

**Files.** Each is at `https://www.elections.act.gov.au/__data/assets/` followed by its path here.

| File                                                                                                                                          |      Bytes | SHA-256                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------: | ------------------------------------------------------------------ |
| [`text_file/0005/2603156/BrindabellaTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0005/2603156/BrindabellaTotal.txt)   | 10,291,076 | `994e99de7bc7044cf367b9c048fc58496ccfefd4a6e9d86fd037e66f5a1dc78b` |
| [`text_file/0008/2603159/GinninderraTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0008/2603159/GinninderraTotal.txt)   | 10,968,133 | `2998ed00716043db2d0bf4767363c64b0136791a8baf7c462653eca5e83530ee` |
| [`text_file/0019/2603161/KurrajongTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0019/2603161/KurrajongTotal.txt)       | 10,767,415 | `16f579bde73cad40dfd88ba2d58fb3005c6b4dba6fe5721a589c116adc209dd6` |
| [`text_file/0020/2603162/MurrumbidgeeTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0020/2603162/MurrumbidgeeTotal.txt) | 11,014,424 | `5151cc15f7c0914ff0486ad4b0212b14aa1f90876275981e9d20cc0026569cc0` |
| [`text_file/0020/2610704/YerrabiTotal.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0020/2610704/YerrabiTotal.txt)           |  9,370,234 | `1d30d40b9550cc563ddf5bfdf83b1e26bc4c0c915f90760fca6495da33312aa2` |
| [`text_file/0006/2603157/candidates.txt`](https://www.elections.act.gov.au/__data/assets/text_file/0006/2603157/candidates.txt)               |      3,667 | `5ef9b69c403ed8ab2989bd955a0545e2c6abee573d813c6fc01356e8798dbd9f` |

The official distributions of preferences are spreadsheets on its [distribution of preferences page](https://www.elections.act.gov.au/elections/previous-assembly-elections/2024-election/distribution-of-preferences-2024), each at that page's URL followed by `/` and its name. Table 1 of each electorate counts ballot papers, and table 2 counts votes.

| File                             |  Bytes | SHA-256                                                            |
| -------------------------------- | -----: | ------------------------------------------------------------------ |
| `table1_Brindabella-FINAL.xlsx`  | 20,804 | `9c490eefc431df6a960d554bfe34a43ebf1ca58be55794d648edea0bbebb0d5e` |
| `table2_Brindabella-FINAL.xlsx`  | 23,205 | `d36ba5f588bb81bd253b603b5d9c13b2ad5032110004698c83636ab9f36deedb` |
| `table1_Ginninderra-FINAL.xlsx`  | 26,735 | `7ee0fdd9368f4e2f5fbb137e229bbf0a1f16ad5f12f7e9d0beb206ad06488871` |
| `table2_Ginninderra-FINAL.xlsx`  | 30,770 | `330547c75ca249754b4cf11cd9f9ea839050c1b6f250bed36451a277f5168b69` |
| `table1_Kurrajong-FINAL.xlsx`    | 32,179 | `786cfac045b6493305b0f638f0338c25723cfab8bcc162bfd070f3de386624fd` |
| `table2_Kurrajong-FINAL.xlsx`    | 41,724 | `7d9953f66712efb5059a79ed88a1e349b15b5067b9f4901684ba53da9f9a4531` |
| `table1_Murrumbidgee-FINAL.xlsx` | 20,885 | `9dcd2450b7dea4343545ba0a9997fe7837d6e578dc5f209558fbf9f88d7e75e4` |
| `table2_murrumbidgee-FINAL.xlsx` | 23,149 | `e928d672b7cee49fc895114cf274df6ad66f5998d1f7f6b3f1bda97ccea111f4` |
| `table1_Yerrabi-FINAL.xlsx`      | 23,331 | `3fdad83521d4a72f7f9668e888e503bc37ee2a5a13199cedb14be0df0624e0a6` |
| `table2_Yerrabi-FINAL.xlsx`      | 25,849 | `9c20dc5a869d2fc9b6dae630b36ab454e2b4771dd88380ef21eef8b031d31dab` |

**Ballots.** Every ballot in the files is formal. Each electorate's count matches both the formal votes in Elections ACT's [results by electorate](https://www.elections.act.gov.au/elections_and_voting/past_act_legislative_assembly_elections/2024-election/2024-election-results) and the total papers counted at count 1 in its table 1. The informal counts are from the same results.

| Electorate   | Seats | Ballots | Informal |
| ------------ | ----: | ------: | -------: |
| Brindabella  |     5 |  58,246 |    1,416 |
| Ginninderra  |     5 |  56,052 |    1,156 |
| Kurrajong    |     5 |  48,922 |      750 |
| Murrumbidgee |     5 |  55,849 |      930 |
| Yerrabi      |     5 |  54,954 |    1,095 |
| All          |    25 | 274,023 |    5,347 |

**Conversion.** Each electorate's file is comma-separated text with a header row, `batch,pindex,pref,pcode,ccode,rcand`, and a row for each preference on each ballot paper. Elections ACT has already cut each paper at its first missing or repeated number, so:

1. The rows that share a `batch` and a `pindex` are one ballot, ranking a candidate for each row, in the order of `pref`, from 1.
2. A row's candidate is the one that `candidates.txt` gives for the electorate's `ecode`, the row's `pcode` and its `ccode`, named by its `cname`, such as `MORRIS, Deborah`. The electorates' codes are 1 Brindabella, 2 Ginninderra, 3 Kurrajong, 4 Murrumbidgee and 5 Yerrabi.

`rcand`, the candidate's place on that paper's Robson rotation, doesn't change the ballot.

**Expected result.** Each electorate's final distribution of preferences, dated 26 October 2024: table 1's papers and table 2's votes, at every count.
