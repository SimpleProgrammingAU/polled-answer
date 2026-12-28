// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { describe, expect, it } from 'vitest';

import { issuesHeading, messages, myResultsHeading, page, resultsHeading } from './words.ts';

// Only what a number changes. The words themselves are Sam Janda's to choose.
describe('words with a number in them', () => {
	it.each([
		[1, '1 issue to resolve'],
		[5, '5 issues to resolve'],
	])('say %d in the heading over what to fix', (issues, heading) => {
		expect(issuesHeading(issues)).toBe(heading);
	});

	it('say how many ballots the results are from', () => {
		expect(resultsHeading(55)).toBe('Results from these 55 ballots');
		expect(myResultsHeading(1)).toBe('Results from my 1 ballot');
	});

	it.each([
		['the most ballots', messages.tooManyBallots(10_000), '10,000'],
		['the last place', messages.notAPlace(3), '3'],
		['a skipped place', messages.skipped(2), '2'],
		['the most options', messages.mostOptions(10), '10'],
		['the most ballot groups', messages.mostGroups(30), '30'],
		['the ballots being counted', messages.counting(1200), '1,200'],
		['the ballots counted', messages.counted(1200), '1,200'],
		['the wait', messages.busy(12), '12'],
		['the ballot groups about to go', messages.aboutToLose(3), '3'],
		['one ballot group about to go', messages.aboutToLose(1), '1'],
	])('say %s', (_, message, number) => {
		expect(message).toContain(number);
	});

	it('tell twice from more', () => {
		expect(messages.repeated(2, 2)).not.toBe(messages.repeated(2, 3));
		expect(messages.repeated(2, 3)).toContain('3');
	});
});

it("fits what a search engine shows of the page's description", () => {
	expect(page.description.length).toBeLessThanOrEqual(155);
});
