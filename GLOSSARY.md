# Polled Answer

A platform for running polls and teaching how ballots are cast and counted under different voting methods.

## Polls

**Poll**:
A single question put to an electorate, with one set of options, one voting method and one result.
_Avoid_: Election, vote (for the poll), survey, referendum

**Option**:
Something a voter can choose in a poll. A candidate or a party is one kind of option.
_Avoid_: Candidate, choice, answer

**Secret poll**:
A poll in which nobody, including the organiser, can learn how any voter voted.
_Avoid_: Anonymous poll, private poll

**Recorded poll**:
A poll in which each ballot is public and attributed to its voter.
_Avoid_: Public vote, open ballot, roll-call vote

**Audience**:
Who may see a poll's results and audit data: the public, or only the poll's electorate.
_Avoid_: Visibility, privacy level

**Public disclosure**:
An item from a poll whose audience is its electorate that is published to everyone anyway, such as its turnout or result.
_Avoid_: Public summary

## Counting

**Voting method**:
The rules that turn a poll's ballots into its result, such as plurality, instant-runoff or Schulze.
_Avoid_: Polling methodology, polling system, tally method, electoral system, sub-method, variant, rule set

**Seat**:
One of the places a poll's result fills. A single-winner voting method fills one, and a multi-winner one fills several, where under a party-list method one option can win more than one.
_Avoid_: Position, vacancy

**Method family**:
A group of voting methods that share a counting idea, such as STV or Condorcet. Each voting method belongs to exactly one family, and a poll always names a voting method, never a family.
_Avoid_: Parent method, method type, category

**Method spec**:
Everything that specifies one voting method: its catalogue entry and its spec versions. Read with the ballot types and tie-break framework it names, it says exactly how the voting method counts.
_Avoid_: Method specification, method definition, method page

**Method catalogue**:
Every voting method Polled Answer describes, with its family, whether or not it has a spec version yet.
_Avoid_: Method list, method registry

**Catalogue entry**:
A voting method's entry in the method catalogue: its name, family and properties, and the voting criteria it passes and fails, each with its sources. Correcting it changes no count, so it needs no new spec version.
_Avoid_: Method metadata, method listing

**Voting criterion**:
A standard that a voting method meets, or fails, across every possible set of voters' preferences, such as always electing the Condorcet winner when there is one.
_Avoid_: Axiom, fairness criterion, property

**Spec version**:
One of the numbered versions in which a method spec says how its voting method counts, which a poll's frozen rules name. What it specifies never changes: a correction is a new spec version, and a poll is still counted under the version its rules froze with, so it causes no recount.
_Avoid_: Method version, spec revision, spec release

**Rules**:
What a poll's count follows: its voting method, spec version and parameters. They freeze when the poll leaves Draft, with its options and settings.
_Avoid_: Configuration, poll settings (for the rules)

**Family page**:
The page that explains a method family's shared idea, for teaching. It never says how a voting method counts: each method spec says that in full.
_Avoid_: Family spec, family overview

**Tie-break framework**:
The versioned rules that every spec version relies on for ties: how it declares its tie-break points, and how the lot order is drawn.
_Avoid_: Tie-break rules, tie-break policy

**Tie-break point**:
A place in a voting method's count where options can tie, which its spec version declares, with the rules that break the tie there. The lot order breaks whatever those rules leave.
_Avoid_: Tie situation, tie-break step

**Lot order**:
A poll's order of its options, drawn from its seed, which breaks any tie that a spec version's own rules leave, in favour of the option that comes first.
_Avoid_: Random order, tie-breaking order, draw

**Chance**:
The share of all possible lot orders under which a count of the same ballots, under the same rules, elects an option. It says how much a result depended on the lot order, and nothing about how the voters might have voted.
_Avoid_: Probability, odds, likelihood, margin of error

**Count**:
The working-out of a poll's result from its ballots, under its rules, which its trace records step by step. A recount is a later count of the same ballots.

**Result**:
What a poll's count gives: the options it elects to its seats, in the order its spec version gives them, with the engine version that counted it. An option that wins several seats, under a party-list method, is in it once for each.
_Avoid_: Outcome

**Trace**:
The step-by-step account of how a count reached its result, such as which option was excluded in each round and where its ballots went.
_Avoid_: Log, audit trail, explanation, breakdown

**Round**:
One of the numbered steps of a count under a voting method that counts in rounds, such as instant-runoff or Australian Senate STV. Under instant-runoff each round counts every ballot for the continuing options, and under Australian Senate STV round 1 counts first preferences and each later round makes one transfer.
_Avoid_: Count (for a round), stage

**Total**:
The number a count gives an option, to elect or exclude it by, such as how many ballots mark it under Plurality, its votes in an STV count with a quota, or its Borda score.
_Avoid_: Count (for an option's total), tally (for an option's total)

**Transfer**:
A step of a count that moves ballots from an option to the options they rank next: an excluded option's ballots or, in an STV count with a quota, an elected option's ballots, which carry its surplus at a transfer value. Australian Senate STV transfers an excluded option's ballots in parcels, one transfer each.
_Avoid_: Distribution (for a transfer)

**Excluded option**:
An option that a count stops counting ballots for, part-way through, so that its ballots count for the options they rank next. Instant-runoff's spec version 1 says it's eliminated.
_Avoid_: Eliminated option (except about instant-runoff), defeated option

**Continuing option**:
An option still in a count that goes in rounds: one that the count hasn't excluded or, in an STV count with a quota, elected. A ballot counts for the continuing option it ranks highest.
_Avoid_: Remaining option, active option, hopeful

**Exhausted ballot**:
A ballot that stops counting for any option part-way through a count, because it ranks no continuing option.
_Avoid_: Inactive ballot, exhausted vote (for the ballot), wasted vote

**Quota**:
The number of votes that elects an option in an STV count, worked out from the votes in the count and the number of seats.
_Avoid_: Threshold

**Surplus**:
The votes an elected option has beyond the quota, which an STV count transfers to the options its ballots rank next.
_Avoid_: Excess

**Transfer value**:
The part of a vote that a ballot carries in an STV count: a whole vote at first, and less once it's transferred as part of a surplus.
_Avoid_: Weight, ballot value

**Parcel**:
The ballots an excluded option holds at one transfer value, which Australian Senate STV transfers together, in one round.
_Avoid_: Bundle, batch

**Votes**:
An option's total in an STV count with a quota, which decides whether it's elected or excluded. A ballot adds one vote to the option it counts for, or only part of one once it has been transferred as part of a surplus. Votes are never ballots.

**Exhausted votes**:
The votes that exhausted ballots take out of an STV count with a quota: at each transfer, the number of ballots it exhausts multiplied by their transfer value, rounded down.
_Avoid_: Exhausted ballots (for the votes)

**Votes lost to rounding**:
The votes that leave an STV count with a quota because a transfer rounds down what it gives each option: the votes the transferring option loses, less those the others gain and the exhausted votes the transfer adds. They can be fewer than 0.
_Avoid_: Loss by fraction

**Order of election**:
The order in which an STV count with a quota elects its options, which its result gives them in; options elected in the same round go in the order of their votes, most first.
_Avoid_: Election order

**Head-to-head count**:
For two options, how many ballots rank one above the other. A Condorcet method compares the options two at a time by their head-to-head counts.
_Avoid_: Pairwise count, pairwise preference, preference matrix

**Defeat**:
One option beating another: more ballots rank the first above the second than rank the second above the first. When their head-to-head counts are equal, neither beats the other.
_Avoid_: Link

**Margin**:
A defeat's winner's head-to-head count less its loser's, which is how Ranked Pairs measures the defeat's strength.

**Kept defeat**:
A defeat that Ranked Pairs keeps: taking the defeats from the strongest, it keeps each one that doesn't close a cycle with those kept already, and sets the rest aside.
_Avoid_: Locked-in defeat, affirmed defeat

**Strength**:
How strong a defeat is, which Schulze and Ranked Pairs each measure in their own way, such as by its margin under Ranked Pairs. Under Schulze, one option's strength over another is that of its strongest path of defeats to it, a path being as strong as its weakest defeat.
_Avoid_: Beatpath

**Potential winner**:
Under Schulze, an option whose strength over each other option is at least as strong as that option's strength over it. When there are two or more, they're tied for first.
_Avoid_: Schulze winner

**Engine version**:
The version of the tally engine that counted a result, which the result records. What an engine version counts never changes: a fix is a new engine version, and a recount counts under it.
_Avoid_: Engine release, engine build

**Golden dataset**:
A real election's ballots, taken from a public source, that the engine's count is checked against, as a spec version names them. What it holds never changes: a different file, conversion or expected result is a different golden dataset.
_Avoid_: Test fixture, reference data, real-world dataset

**Golden poll**:
A poll made from a golden dataset's ballots, under a spec version that names it.

**Golden test**:
A test that counts a golden dataset under a spec version that names it, and checks the result that spec version records.
_Avoid_: Golden-file test, snapshot test

**Scenario**:
Ballots chosen to show a phenomenon of voting methods, such as the spoiler effect, with what each voting method elects from them. It has one ballot set or more.
_Avoid_: Example, demo, case study

**Ballot set**:
Ballots that are counted together, with their options and lot order. Unlike a poll's, they can be counted under several voting methods, which all count their ballot type.
_Avoid_: Profile, preference schedule

**Ballot group**:
Identical ballots in a ballot set, shown or entered once with how many there are.
_Avoid_: Group (on its own), bloc, pile

**Cross-check**:
A test that counts the same polls with the engine and with an independent implementation of their voting method, and compares what the two give. Each difference is fixed, or explained by a difference in their rules.
_Avoid_: Differential test, oracle test, reference implementation

**Sandbox**:
The part of the API that counts the ballots a request gives it, under the rules it gives, or under each of several, as if they were a poll's. It's for teaching: no poll is created, and nothing is kept.
_Avoid_: Playground, demo, test poll

## Ballots

**Ballot**:
One voter's submitted preferences in one poll.
_Avoid_: Vote (for the ballot), response, submission

**Ballot type**:
The shape of a poll's ballots, such as ranked or scored, and the rules every ballot of that shape follows. Each voting method counts one ballot type, so several voting methods can count the same ballots.
_Avoid_: Ballot format, ballot style, vote type

**Valid ballot**:
A ballot that follows every rule of its ballot type, with its poll's parameters, and every rule its voting method adds. A poll accepts only valid ballots.
_Avoid_: Formal ballot

**Ballot paper**:
A paper that a voter marks by hand, such as a Senate ballot paper, whose marks a spec version's rules turn into a ballot when it's formal; an informal paper gives no ballot.
_Avoid_: Ballot (for the paper)

**Ballot view**:
One of the ways a page shows a ballot for its voter to mark, such as number boxes or a list. The voter chooses it, and it changes nothing about the ballot.
_Avoid_: Ballot format, ballot style, ballot layout

**Superseded ballot**:
A ballot replaced by the same voter's later ballot, in a poll that allows revoting. It stays in the poll log but is not counted.
_Avoid_: Overwritten ballot, deleted ballot

**Receipt**:
A voter's evidence, signed by the operator, that their ballot was accepted.
_Avoid_: Confirmation, proof of vote

## Poll lifecycle

**Draft**:
The state of a poll whose rules can still change.

**Enrolling**:
The state of a poll whose rules are frozen while its electorate enrols.

**Scheduled**:
The state of a poll whose enrolment has closed and which has not yet opened, so its roll can be reviewed.

**Open**:
The state of a poll that is accepting ballots.
_Avoid_: Open poll (for a poll anyone may vote in; see Unrestricted electorate)

**Closed**:
The state of a poll that has stopped accepting ballots but has not been tallied.
_Avoid_: Ended, finished

**Tallied**:
The state of a poll whose result has been counted.
_Avoid_: Counted, finalised

**Annulled**:
The state of a tallied poll whose result its organisation has declared void. Its count stays published.
_Avoid_: Voided, invalidated, overturned

**Cancelled**:
The state of a poll abandoned before it was tallied. A cancelled poll is never tallied.

## People

**Organiser**:
A person who creates and runs polls.
_Avoid_: Pollster, admin, owner, host, organizer

**Organisation**:
A group of organisers who run polls together. Polls belong to an organisation, not to an organiser.
_Avoid_: Team, workspace, tenant, account, organization

**Integrator**:
A platform, approved by the operator, through which its own users act as organisers in Polled Answer.
_Avoid_: Partner, client, tenant, reseller

**Operator**:
The person or organisation that runs a Polled Answer deployment and holds its signing keys.
_Avoid_: Admin, host, provider, platform

**Deployment**:
A running copy of Polled Answer, run by one operator.
_Avoid_: Instance, installation, site

**Website**:
The pages at `polledanswer.com`, which only the maintainer runs.
_Avoid_: Front end, web app

**Visitor**:
A person using the website, whatever part they play in a poll, if any.
_Avoid_: User

**Electorate**:
The set of people entitled to vote in a poll.
_Avoid_: Pool

**Unrestricted electorate**:
An electorate that anyone may join.
_Avoid_: Open poll, public poll

**Member**:
A person entitled to vote in a poll: one of its electorate.
_Avoid_: Eligible voter, elector, constituent

**Voter**:
A member who casts a ballot in a poll.
_Avoid_: Participant, respondent

**Roll**:
The record of a poll's members, listing each one by name.
_Avoid_: Voter roll, electoral roll, member list, register

**Scrutineer**:
A person an organisation appoints to review a poll's roll in place of its members.
_Avoid_: Auditor, observer, returning officer

**Credential**:
What a member uses to prove they belong to a poll's electorate, such as an invite code or a passkey.
_Avoid_: Login, token, key

**Enrolment**:
The step, before a poll opens, in which a member of its electorate obtains their credential.
_Avoid_: Registration, sign-up, onboarding

**Enrolment link**:
A single-use link through which one member of a poll's electorate obtains their credential.
_Avoid_: Invite link, magic link, sign-up link

**District**:
A geographic division used for electoral purposes. Never called an electorate.
_Avoid_: Electorate (in the geographic sense), division, ward

## Integrity

**Poll log**:
The append-only history of everything that happens to one poll, in order: its frozen rules, commitments of its roll, its credential set and its committed value, its ballots and every later change. Nothing in it is ever changed or removed. A later entry can supersede an earlier one, but both stay, so the log always shows what changed and when.
_Avoid_: Ballot log, ledger, chain, audit log

**Seed**:
The 32-byte random value a poll's lot order is drawn from: its committed value, or one drawn from that and a drand round. It's fixed before the poll opens, and its poll log reveals what it's drawn from by the time the result is published.
_Avoid_: Random seed, salt, nonce

**Committed value**:
The random value a poll commits to in its poll log before it opens. It's the poll's seed, unless the poll draws its seed with a drand round, from it and the round's randomness.
_Avoid_: Seed share, secret, pre-seed

**drand round**:
A random value the drand network publishes at a set time, signed so anyone can check it. A poll can choose the first one at least 10 minutes after its closing time to draw its seed with.
_Avoid_: Beacon, random beacon

**Record**:
Anything Polled Answer hashes or signs, such as a poll log entry, a receipt or a checkpoint.
_Avoid_: Attestation, document, artifact

**Amendment**:
A signed entry in a poll log that changes the poll after its rules froze, in any way other than its next step from Draft towards Tallied. It supersedes what it changes and never removes it.
_Avoid_: Edit, correction, revision

**Recount**:
A new count of a tallied or annulled poll's ballots under a corrected engine, which supersedes its earlier result. A recount never changes the poll's state.
_Avoid_: Re-tally

**Credential check**:
A member's view of whether a ballot was cast with their credential. It never shows how many, so it can't reveal a revote.

**Trust point**:
Something a poll relies on that Polled Answer cannot verify, recorded with the poll so its audience knows what it is trusting.

**Guardian**:
One of the independent people who each hold a share of a poll's decryption key, so that only a quorum of them together can decrypt anything from its ballots.
