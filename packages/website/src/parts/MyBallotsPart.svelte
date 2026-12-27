<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The visitor's own ballots, for them to fill in, and what each voting method makes of them.
-->
<script lang="ts">
	import BallotEditor from '@polledanswer/design-system/BallotEditor.svelte';
	import { ballotsIn } from '@polledanswer/design-system/ballots.ts';
	import Comparison from '@polledanswer/design-system/Comparison.svelte';
	import ErrorSummary from '@polledanswer/design-system/ErrorSummary.svelte';
	import Notice from '@polledanswer/design-system/Notice.svelte';
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';

	import { countBallots, type AskOptions, type Result } from '../count.ts';
	import { lotOrderFor } from '../lot-order.ts';
	import {
		ballotsFrom,
		firstChoicesOf,
		groupsFilledIn,
		issuesIn,
		mostEntered,
		writtenOut,
		type MyBallots,
	} from '../own-ballots.ts';
	import type { Countable, MyMethods } from '../scenarios.ts';
	import { issuesHeading, labels, messages, myResultsHeading, page } from '../words.ts';
	import BeforeLosing from './BeforeLosing.svelte';
	import CountButton, { type Outcome } from './CountButton.svelte';
	import FollowSelect from './FollowSelect.svelte';
	import Paragraphs from './Paragraphs.svelte';

	interface Props {
		/** The `id` of the heading. */
		readonly id: string;
		/** The ballots, which the visitor changes. */
		mine: MyBallots;
		/** The voting methods that count them. */
		readonly methods: MyMethods;
		/** Whether the visitor has changed the ballots since they started. */
		readonly isChanged: boolean;
		/** Whether to go to the ballots when they appear, since the visitor has just asked for them. */
		readonly takesFocus: boolean;
		/** Clears the ballots, and starts from nothing. */
		readonly onStartAgain: () => void;
	}

	let { id, mine = $bindable(), methods, isChanged, takesFocus, onStartAgain }: Props = $props();

	const resultsId = 'my-results';
	const limits = {
		options: {
			most: mostEntered.options,
			reached: messages.mostOptions(mostEntered.options),
		},
		groups: { most: mostEntered.groups, reached: messages.mostGroups(mostEntered.groups) },
	};

	/** Counted ballots, as they were then, with what each voting method made of them. */
	interface Results {
		readonly from: string;
		readonly ranked: Countable;
		readonly rankedResults: readonly Result[];
		readonly firstChoiceResults: readonly Result[];
	}

	let results = $state.raw<Results>();
	let followed = $state('');
	let startAgainButton = $state<HTMLButtonElement>();
	let isAsking = $state(false);
	// How many times the visitor has asked for a count with something left to fix, until everything is fixed.
	let refusals = $state(0);
	// The fields whose errors show. An error comes up only once the visitor has left its field, and goes as soon as it's fixed.
	const pointedOut = new SvelteSet<string>();

	const now = $derived(writtenOut(mine.entered));
	const issues = $derived(issuesIn(mine.entered));
	const shown = $derived(issues.filter(({ field }) => pointedOut.has(field)));
	const errors = $derived(new Map(shown.map(({ field, message }) => [field, message])));
	const ballots = $derived(ballotsIn(ballotsFrom(mine.entered).ballots));

	function inSentence(message: string): string {
		return `${message.charAt(0).toLowerCase()}${message.slice(1)}`;
	}

	$effect(() => {
		if (shown.length === 0) {
			refusals = 0;
		}
	});

	function pointOut(fields: readonly string[]): void {
		for (const field of fields) {
			const issue = issues.find((each) => each.field === field);
			if (issue === undefined) {
				pointedOut.delete(field);
			} else if (!issue.isUnfilled) {
				pointedOut.add(field);
			}
		}
	}

	function isReady(): boolean {
		for (const { field } of issues) {
			pointedOut.add(field);
		}
		if (issues.length > 0) {
			refusals += 1;
		}
		return issues.length === 0;
	}

	async function count(options: AskOptions): Promise<Outcome> {
		const from = now;
		const ids = mine.entered.options.map((option) => option.id);
		mine.lotOrder = lotOrderFor(ids, mine.lotOrder);
		const entered = ballotsFrom(mine.entered);
		const lotOrder = mine.lotOrder.map((each) => entered.options[ids.indexOf(each)] ?? '');
		const ranked = { ...entered, lotOrder, methods: methods.ranked };
		const firstChoices = {
			...ranked,
			ballots: firstChoicesOf(entered.ballots),
			methods: methods.firstChoices,
		};
		const [every, first] = await Promise.all([
			countBallots(ranked, options),
			countBallots(firstChoices, options),
		]);
		if ('failure' in every) {
			return every;
		}
		if ('failure' in first) {
			return first;
		}
		return {
			show: () => {
				if (!entered.options.includes(followed)) {
					followed = '';
				}
				results = {
					from,
					ranked,
					rankedResults: every.results,
					firstChoiceResults: first.results,
				};
			},
			shownAt: resultsId,
		};
	}

	function goToHeading(heading: HTMLElement): void {
		if (!takesFocus) {
			return;
		}

		heading.focus({ preventScroll: true });
		heading.scrollIntoView({ block: 'start' });
	}

	function startAgain(): void {
		if (isChanged) {
			isAsking = true;
		} else {
			onStartAgain();
		}
	}

	async function keep(): Promise<void> {
		isAsking = false;
		await tick();
		startAgainButton?.focus();
	}
</script>

{#snippet otherButtons()}
	<button
		class="pa-button pa-button-quiet"
		type="button"
		bind:this={startAgainButton}
		onclick={startAgain}
	>
		{labels.startAgain}
	</button>
{/snippet}

<section class="pa-section" aria-labelledby={id}>
	<div class="pa-wrap pa-parts">
		<div class="pa-stack">
			<div class="pa-columns">
				<h2 class="pa-heading" {id} tabindex="-1" {@attach goToHeading}>
					{labels.myBallots}
				</h2>
				<div class="pa-stack">
					<Paragraphs words={page.myBallots} />
					<Paragraphs words={page.privacy} />
				</div>
			</div>
			{#if refusals > 0}
				{#key refusals}
					<ErrorSummary
						heading={issuesHeading(shown.length)}
						level={3}
						problems={shown.map(({ field, place, message }) => {
							return {
								field,
								message: `${place}: ${inSentence(message)}`,
							};
						})}
					/>
				{/key}
			{/if}
		</div>
		<div class="pa-divided pa-stack">
			<BallotEditor bind:ballots={mine.entered} {errors} {limits} onLeave={pointOut} />
			<CountButton
				label={labels.countMine}
				{ballots}
				subject={now}
				{count}
				{isReady}
				children={otherButtons}
			/>
			{#if isAsking}
				<BeforeLosing
					heading={labels.clears}
					level={3}
					groups={groupsFilledIn(mine.entered)}
					confirm={labels.clear}
					onConfirm={onStartAgain}
					onKeep={keep}
				/>
			{/if}
		</div>
		{#if results}
			<div class="pa-divided pa-parts">
				<Comparison
					heading={myResultsHeading(ballotsIn(results.ranked.ballots))}
					id={resultsId}
					level={3}
					options={results.ranked.options}
					lotOrder={results.ranked.lotOrder}
					results={results.rankedResults}
					{followed}
				>
					{#if results.from !== now}
						<Notice heading={labels.changed} level={4}>
							<p>{messages.changed}</p>
						</Notice>
					{/if}
					<FollowSelect options={results.ranked.options} bind:followed />
				</Comparison>
				<Comparison
					heading={labels.firstChoices}
					id="my-first-choices"
					level={3}
					options={results.ranked.options}
					lotOrder={results.ranked.lotOrder}
					results={results.firstChoiceResults}
					{followed}
				/>
			</div>
		{/if}
	</div>
</section>
