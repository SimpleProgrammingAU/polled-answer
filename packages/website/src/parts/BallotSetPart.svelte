<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
One of a scenario's ballot sets: its ballots, and their results once they're counted.
-->
<script lang="ts">
	import { ballotViews, type BallotView } from '@polledanswer/design-system/ballot-view.ts';
	import BallotGroups from '@polledanswer/design-system/BallotGroups.svelte';
	import { ballotsIn, countInWords } from '@polledanswer/design-system/ballots.ts';
	import Comparison from '@polledanswer/design-system/Comparison.svelte';
	import Credit from '@polledanswer/design-system/Credit.svelte';
	import Radio from '@polledanswer/design-system/Radio.svelte';
	import { tick, type Snippet } from 'svelte';

	import type { AskOptions, Counted } from '../count.ts';
	import { canCopy } from '../own-ballots.ts';
	import type { BallotSet, PageScenario } from '../scenarios.ts';
	import { labels, messages, resultsHeading } from '../words.ts';
	import BeforeLosing from './BeforeLosing.svelte';
	import CountButton, { type Outcome } from './CountButton.svelte';

	interface Props {
		/** The ballots. */
		readonly ballotSet: BallotSet;
		/** Where they're from, when they're a real election's. */
		readonly dataset: PageScenario['dataset'];
		/** The `id` of the heading over their results. */
		readonly resultsId: string;
		/** What came of counting them, once they've been counted. */
		readonly counted: Counted | undefined;
		/** Counts them again, when only their count failed. */
		readonly countAgain: (options: AskOptions) => Promise<Outcome>;
		/** The option that the visitor follows, or nothing at all. */
		readonly followed: string;
		/** How the ballots are shown. */
		readonly view: BallotView;
		/** Runs when the visitor picks another way to show them. Only the first ballot set has the choice, which is for them all. */
		readonly onView?: ((view: BallotView) => void) | undefined;
		/** How many ballot groups of the visitor's own a copy of these would replace, or nothing when it would replace nothing they entered. */
		readonly replaces: number | undefined;
		/** Copies these ballots to the visitor's own. */
		readonly onCopy: () => void;
		/** What goes above the first results: how to read them, and the list of options to follow. */
		readonly children?: Snippet | undefined;
	}

	const {
		ballotSet,
		dataset,
		resultsId,
		counted,
		countAgain,
		followed,
		view,
		onView,
		replaces,
		onCopy,
		children,
	}: Props = $props();

	const headingId = $props.id();
	const ballots = $derived(ballotsIn(ballotSet.ballots));

	let isAsking = $state(false);
	let copyButton = $state<HTMLButtonElement>();

	function copy(): void {
		if (replaces === undefined) {
			onCopy();
		} else {
			isAsking = true;
		}
	}

	async function keep(): Promise<void> {
		isAsking = false;
		await tick();
		copyButton?.focus();
	}
</script>

<section class="pa-section" aria-labelledby={headingId}>
	<div class="pa-wrap pa-parts">
		<div class="pa-stack">
			<div class="pa-stack">
				<h3 class="pa-heading" id={headingId}>{ballotSet.description}</h3>
				<p>{countInWords(ballots)}</p>
			</div>
			{#if onView}
				<Radio
					question={labels.showAs}
					choices={ballotViews}
					value={view}
					onPick={onView}
				/>
			{/if}
			<BallotGroups ballots={ballotSet.ballots} {view} {headingId} level={4} />
			{#if dataset}
				<Credit
					credit={dataset.credit}
					url={dataset.url}
					licence={dataset.licence}
					changes={dataset.changes}
					level={4}
				/>
			{/if}
			{#if isAsking}
				<BeforeLosing
					heading={labels.replaces}
					level={4}
					groups={replaces ?? 0}
					confirm={labels.replace}
					onConfirm={() => {
						isAsking = false;
						onCopy();
					}}
					onKeep={keep}
				/>
			{:else if canCopy(ballotSet)}
				<div class="pa-actions">
					<button
						class="pa-button pa-button-quiet"
						type="button"
						bind:this={copyButton}
						onclick={copy}
					>
						{labels.change}
					</button>
				</div>
			{/if}
		</div>
		{#if counted}
			<div class="pa-divided">
				{#if 'results' in counted}
					<Comparison
						heading={resultsHeading(ballots)}
						id={resultsId}
						ballotsId={headingId}
						level={3}
						options={ballotSet.options}
						lotOrder={ballotSet.lotOrder}
						results={counted.results}
						{followed}
						{...children === undefined ? {} : { children }}
					/>
				{:else}
					<div class="pa-stack">
						<h3 class="pa-heading">{resultsHeading(ballots)}</h3>
						<CountButton
							label={labels.count}
							{ballots}
							count={countAgain}
							failure={counted.failure}
							heading={labels.setNotCounted}
							level={4}
							explain={() => messages.setFailed}
						/>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</section>
