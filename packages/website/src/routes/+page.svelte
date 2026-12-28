<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The website's one page, where a visitor compares voting methods on the same ballots.
-->
<script lang="ts">
	import { onMount } from 'svelte';

	import {
		copyOf,
		groupsFilledIn,
		keepBallots,
		keptBallots,
		noBallots,
		writtenOut,
		type MyBallots,
	} from '../own-ballots.ts';
	import MyBallotsPart from '../parts/MyBallotsPart.svelte';
	import Paragraphs from '../parts/Paragraphs.svelte';
	import ScenarioPart from '../parts/ScenarioPart.svelte';
	import type { BallotSet } from '../scenarios.ts';
	import { labels, messages, page } from '../words.ts';
	import type { PageData } from './$types';

	interface Props {
		/** What the page was built with. */
		readonly data: PageData;
	}

	const { data }: Props = $props();

	const myBallotsId = 'my-ballots';
	let mine = $state(noBallots());
	// How many times other ballots have taken the place of what was entered.
	let starts = $state(0);
	let isRestored = $state(false);

	const isChanged = $derived(writtenOut(mine.entered) !== mine.startedAs);

	function startWith(ballots: MyBallots): void {
		mine = ballots;
		starts += 1;
	}

	onMount(() => {
		// A visitor can start to fill in the ballots before this runs, and then those are the ones they want.
		if (!isChanged) {
			mine = keptBallots(() => sessionStorage) ?? mine;
		}
		isRestored = true;
	});

	$effect(() => {
		if (isRestored) {
			keepBallots($state.snapshot(mine), () => sessionStorage);
		}
	});
</script>

<svelte:head>
	<title>{labels.site}</title>
	<meta name="description" content={page.description} />
</svelte:head>

<section class="pa-section">
	<div class="pa-wrap pa-stack">
		<h1 class="pa-title">
			{page.title.before}<span class="pa-mark">{page.title.highlighted}</span>{page.title
				.after}
		</h1>
		<Paragraphs words={page.introduction} />
		<noscript><p class="pa-text">{messages.noScript}</p></noscript>
	</div>
</section>
<ScenarioPart
	scenarios={data.scenarios}
	{myBallotsId}
	replaces={isChanged ? groupsFilledIn(mine.entered) : undefined}
	onCopy={(ballotSet: BallotSet) => {
		startWith(copyOf(ballotSet));
	}}
/>
{#key starts}
	<MyBallotsPart
		id={myBallotsId}
		bind:mine
		methods={data.methods}
		{isChanged}
		takesFocus={starts > 0}
		onStartAgain={() => {
			startWith(noBallots());
		}}
	/>
{/key}
<section class="pa-section">
	<div class="pa-wrap pa-columns">
		<h2 class="pa-heading">{labels.about}</h2>
		<div class="pa-stack">
			<Paragraphs words={page.about} />
			<a
				class="pa-link pa-link-alone"
				href="https://github.com/SimpleProgrammingAU/polled-answer"
			>
				{labels.gitHub}
			</a>
		</div>
	</div>
</section>
