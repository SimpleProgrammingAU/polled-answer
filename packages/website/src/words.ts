// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Every word of the website's own. Sam Janda writes them, so what an AI put here to hold a place goes through placeholder(), and `pnpm check:words` lists what's left of it (docs/agents/website-words.md). The scenarios' words, and the voting methods' names, come from the API's files.

import { countInWords } from '@polledanswer/design-system/ballots.ts';

const numbers = new Intl.NumberFormat('en-AU');

// Marks words that hold a place until the website's own are written: what the words will say, or a message plain enough to work with. The page shows them as they are.
function placeholder<const Words>(words: Words): Words {
	return words;
}

/** What the pages say, in paragraphs. */
export const page = {
	/** The comparison's title, with the phrase that's highlighted. */
	title: placeholder({
		/** What comes before that phrase. */
		before: 'The same ballots can have ',
		/** The phrase. */
		highlighted: 'different winners',
		/** What comes after it. */
		after: '',
	}),
	/** Under the title. */
	introduction: placeholder([
		'What to do here: pick a scenario or enter ballots, count them, and compare the winners',
		'For someone new to the idea: a voting method is a way of counting ballots',
	]),
	/** Before a scenario's ballots, until every scenario has a scene of its own. */
	scene: placeholder('Who’s voting, and on what, without who wins'),
	/** Above a scenario's first results, and above the results from the visitor's own ballots. */
	howToRead: placeholder([
		'Voting methods are in order, A to Z, so none is put first',
		'Each shows the elected option first, then the others in the order the poll gives, which says nothing about how close they came',
	]),
	/** Beside the heading "My ballots". */
	myBallots: placeholder([
		'What this part is for: change who’s voting, and see whether the winners change',
		'How to fill it in: name the options, then number them on each ballot, with 1 for the first choice',
		'A ballot can leave options without a number',
		'“How many ballots” is how many are the same as this one',
	]),
	/** Under that. */
	privacy: placeholder([
		'The ballots stay in this browser tab, and go when it closes',
		'They’re sent to Polled Answer’s server only to be counted, and it doesn’t keep them',
		'The options’ names are never sent: the page sends numbers in their place',
	]),
	/** The last section. */
	about: placeholder([
		'What it is: open-source voting methods, each with its rules written out, and an API that counts ballots',
		'What it’s for: polls whose results anyone in the audience can check',
		'It’s early, and running polls comes later',
	]),
	/** What a search engine shows under the site's name. */
	description: placeholder(
		'What the page does, for someone who has never heard of it: count the same ballots with different voting methods, and compare the winners',
	),
	/** On the page about AI, under the heading "The temporary logo". */
	temporaryLogo: {
		/** What comes before the logo. */
		introduction:
			'I am a firm believer that AI is not a substitute for human artistic expression. However, it is also what has given me the resources to be able to make this website. I have held the domain polledanswer.com for the better part of 10 years and now I can finally make use of it. So with that in mind, please bear with me and my AI slop imagery:',
		/** What comes after it, as a list. */
		points: [
			'The logo (and browser tab icon) are temporary',
			'They are AI generated and any other images that are AI generated will be just as clearly marked',
			'A real human will be paid for the final graphic direction of the site',
			'polledanswer.com will have no AI imagery in the future',
		],
	},
	/** Under the heading "How AI is used". */
	howAiIsUsed: [
		'The codebase behind this website would not have been possible without agents putting in the vast bulk of the code output. All code is pulled into production by hand.',
		'No AI is involved in the counting of ballots or the resolution of outcomes.',
		'Every sentence on this website is written by a person.',
	],
	/** Under that: the sentence with the link to the rules on AI. */
	aiStatement: {
		/** What comes before the link. */
		before: 'See ',
		/** The words that are the link. */
		link: 'Simple Programming’s AI ethics statement',
		/** What comes after it. */
		after: ' for further information.',
	},
	/** In place of a page that didn't load. */
	notLoaded: [
		'A connection error has occurred.',
		'Don’t worry, any ballots you’ve entered are saved to the tab.',
	],
	/** On the page for an address that has nothing at it. */
	notFound: placeholder([
		'Nothing is at this address',
		'What to do: check the address, or go to the comparison',
	]),
} as const;

/**
The headings, buttons and other short labels, which Sam Janda approved with the page's design. The components in the design system hold the rest.
@enum
*/
export const labels = {
	/** The website's name, which is the comparison's name in a browser's tab. */
	site: 'Polled Answer',
	/** The list of scenarios. */
	scenario: 'Scenario',
	/** The scenarios whose ballots were written for them. */
	madeUp: 'Made-up ballots',
	/** The scenarios whose ballots are from an election. */
	real: 'Real elections',
	/** The link down to the visitor's own ballots. */
	useMyOwn: 'Use my own ballots',
	/** The button that counts a scenario's ballots. */
	count: 'Count the ballots',
	/** The button that counts again, after a count that failed. */
	tryAgain: 'Try again',
	/** The choice of how ballots are shown. */
	showAs: 'Show the ballots as',
	/** The button that copies ballots to the visitor's own. */
	change: 'Change these ballots',
	/** The list of options to follow. */
	follow: 'Follow an option through every result',
	/** The choice to follow none. */
	followNone: 'None',
	/** The heading over what a scenario shows. */
	shows: 'What this scenario shows',
	/** The heading over a scenario's sources. */
	sources: 'Sources',
	/** The heading of the visitor's own ballots. */
	myBallots: 'My ballots',
	/** The button that counts them. */
	countMine: 'Count my ballots',
	/** The button that clears them. */
	startAgain: 'Start again',
	/** The heading over what Plurality makes of them. */
	firstChoices: 'If each voter marks only their first choice',
	/** The heading when no count was made. */
	notCounted: 'The ballots weren’t counted',
	/** The heading when one ballot set's count failed. */
	setNotCounted: 'These ballots weren’t counted',
	/** The heading that asks before the visitor's ballots are copied over. */
	replaces: 'This replaces the ballots you’ve entered',
	/** The button that goes ahead with that. */
	replace: 'Replace',
	/** The heading that asks before the visitor's ballots are cleared. */
	clears: 'This clears the ballots you’ve entered',
	/** The button that goes ahead with that. */
	clear: 'Clear',
	/** The button that leaves them as they are. */
	keep: 'Keep',
	/** The heading over results from before a change. */
	changed: 'You’ve changed your ballots',
	/** The last section's heading. */
	about: 'About Polled Answer',
	/** The link to the repository. */
	gitHub: 'Polled Answer on GitHub',
	/** The title of the page about AI, and the footer's link to it. */
	ai: 'AI ethics',
	/** The heading over why the logo is temporary. It goes when a person has designed the final one. */
	temporaryLogo: 'The temporary logo',
	/** The heading over what AI does. */
	howAiIsUsed: 'How AI is used',
	/** The title in place of a page that didn't load. */
	notLoaded: 'This page didn’t load',
	/** The title of the page for an address that has nothing at it. */
	notFound: 'Page not found',
	/** The link from there to the comparison. */
	compare: 'Compare voting methods',
} as const;

/**
Writes the heading over a ballot set's results.
@param ballots - How many ballots were counted.
@returns The heading, with the number in it.
@example
```ts
resultsHeading(55); // 'Results from these 55 ballots'
```
*/
export function resultsHeading(ballots: number): string {
	return `Results from these ${countInWords(ballots)}`;
}

/**
Writes the heading over the results from a visitor's own ballots.
@param ballots - How many ballots were counted.
@returns The heading, with the number in it.
@example
```ts
myResultsHeading(11); // 'Results from my 11 ballots'
```
*/
export function myResultsHeading(ballots: number): string {
	return `Results from my ${countInWords(ballots)}`;
}

/**
Writes the heading over what a visitor has to fix.
@param issues - How many things there are.
@returns The heading, with the number in it.
@example
```ts
issuesHeading(5); // '5 issues to resolve'
```
*/
export function issuesHeading(issues: number): string {
	return `${numbers.format(issues)} ${issues === 1 ? 'issue' : 'issues'} to resolve`;
}

/** What the page says when something happens. Each is a sentence, or a function that puts numbers in one. */
export const messages = {
	/** An option has no name. */
	noName: placeholder('Enter a name'),
	/** Two options have the same name. */
	sameName: placeholder('Another option has this name'),
	/** How many ballots isn't a whole number from 1. */
	notACount: placeholder('Enter a whole number, such as 12'),
	/** There are too many ballots, over every ballot group. */
	tooManyBallots: placeholder(
		(most: number) => `There can be ${countInWords(most)} at most, over every ballot group`,
	),
	/** A box has something other than a place that an option can have. */
	notAPlace: placeholder((last: number) => `Enter a number from 1 to ${numbers.format(last)}`),
	/** Two or more boxes of a ballot have the same number. */
	repeated: placeholder(
		(place: number, times: number) =>
			`${numbers.format(place)} is used ${times === 2 ? 'twice' : `${numbers.format(times)} times`}`,
	),
	/** A ballot skips a number. */
	skipped: placeholder((place: number) => `There’s no ${numbers.format(place)}`),
	/** A ballot has no numbers. */
	noPlaces: placeholder('Number at least one option'),
	/** There are as many options as there can be. */
	mostOptions: placeholder(
		(most: number) => `That’s the most options there can be: ${numbers.format(most)}`,
	),
	/** There are as many ballot groups as there can be. */
	mostGroups: placeholder(
		(most: number) => `That’s the most ballot groups there can be: ${numbers.format(most)}`,
	),
	/** A count is still going. */
	counting: placeholder((ballots: number) => `Counting ${countInWords(ballots)}…`),
	/** A count has finished, which only a screen reader says. */
	counted: placeholder((ballots: number) => `Counted ${countInWords(ballots)}`),
	/** The API was too busy, and the page is about to ask it again. */
	busy: placeholder(
		(seconds: number) =>
			`The server is busy. Trying again in ${numbers.format(seconds)} seconds or so…`,
	),
	/** Why no count was made: the API was still too busy, it didn't answer, or something went wrong in it. */
	failures: {
		/** It was still too busy. */
		busy: placeholder(
			'The server is still busy. The ballots are safe, so try again in a minute.',
		),
		/** It didn't answer. */
		unanswered: placeholder('The server didn’t answer. Check your connection, then try again.'),
		/** Something went wrong in it. */
		broken: placeholder(
			'Something went wrong on the server. The ballots are safe, so try again.',
		),
	},
	/** One ballot set's count failed. */
	setFailed: placeholder('These ballots weren’t counted, but the other results aren’t affected.'),
	/** The visitor's ballots have changed since they were counted. */
	changed: placeholder(
		'These results are from before the change. Count again to see what it did.',
	),
	/** The visitor is about to lose the ballots they entered. */
	aboutToLose: placeholder(
		(groups: number) =>
			`You’ve entered ${numbers.format(groups)} ${groups === 1 ? 'ballot group' : 'ballot groups'}.`,
	),
	/** The lot order broke a tie. It doesn't say that this decided who was elected, since the API doesn't. */
	tieBroken: placeholder('The lot order broke a tie in this count.'),
	/** The browser runs no JavaScript. */
	noScript: placeholder('Counting the ballots needs JavaScript.'),
} as const;
