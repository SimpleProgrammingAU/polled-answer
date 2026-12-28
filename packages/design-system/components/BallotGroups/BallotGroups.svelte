<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Ballots that are exactly alike, shown once with how many there are, in whichever of four ways suits the visitor.
-->
<script lang="ts">
	import { tick } from 'svelte';

	import type { BallotView } from '../../src/ballot-view.ts';
	import {
		ballotInWords,
		ballotsIn,
		countInWords,
		placeInWords,
		rankInWords,
		ranksOf,
		shareInWords,
		type BallotGroup,
	} from '../../src/ballots.ts';
	import { headingTag, type HeadingLevel } from '../../src/heading.ts';

	interface Props {
		/** The ballot groups, in the order they were entered. */
		readonly ballots: readonly BallotGroup[];
		/** The way to show them, which the visitor picks from `ballotViews`. */
		readonly view?: BallotView;
		/** The `id` of the heading over them, which names the table. */
		readonly headingId: string;
		/** The place of each ballot paper's heading in the page's outline. */
		readonly level?: HeadingLevel;
	}

	const { ballots, view = 'papers', headingId, level = 3 }: Props = $props();

	// More groups than `mostAtFirst` start as only the `largest`, since a list a little longer than what it hides isn't worth a button.
	const mostAtFirst = 20;
	const largest = 12;

	let isWhole = $state(false);
	let more = $state<HTMLButtonElement>();

	const isLong = $derived(ballots.length > mostAtFirst);
	const total = $derived(ballotsIn(ballots));
	const places = $derived(Math.max(0, ...ballots.map(({ ballot }) => ranksOf(ballot).length)));
	const inOrder = $derived(ballots.toSorted((a, b) => b.count - a.count));
	const shown = $derived(isLong && !isWhole ? inOrder.slice(0, largest) : inOrder);

	async function showMoreOrFewer(): Promise<void> {
		isWhole = !isWhole;
		await tick();
		// Showing fewer takes away what was above the button, which leaves the screen on a later part of the page.
		if (!isWhole) {
			more?.scrollIntoView({ block: 'center' });
		}
	}

	// The table's rows, each with a cell for every place, whatever its ballot leaves out.
	const rows = $derived(
		shown.map(({ count, ballot }) => {
			const ranks = ranksOf(ballot);
			return {
				count: count.toLocaleString('en-AU'),
				cells: Array.from({ length: places }, (_, index) =>
					rankInWords(ranks[index] ?? []),
				),
			};
		}),
	);

	function percentage(count: number): string {
		return `${((count / total) * 100).toFixed(1)}%`;
	}
</script>

{#snippet ranked(ballot: BallotGroup['ballot'], numberClass: string)}
	{#each ranksOf(ballot) as rank, index (index)}
		{#each rank as option (option)}
			<li><span class={numberClass}>{index + 1}</span>{option}</li>
		{/each}
	{/each}
{/snippet}

{#if view === 'papers'}
	<ul class="pa-papers">
		{#each shown as { count, ballot }, index (index)}
			<li class="pa-panel pa-paper">
				<svelte:element this={headingTag(level)} class="pa-subheading">
					{countInWords(count)}
				</svelte:element>
				<ol>{@render ranked(ballot, 'pa-paper-box')}</ol>
			</li>
		{/each}
	</ul>
{:else if view === 'list'}
	<ul class="pa-ballot">
		{#each shown as { count, ballot }, index (index)}
			<li class="pa-group">
				<strong>{countInWords(count)}</strong>
				<ol class="pa-ranks">{@render ranked(ballot, 'pa-rank')}</ol>
			</li>
		{/each}
	</ul>
{:else if view === 'table'}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (a wide table scrolls, and a keyboard has to reach it to do that) -->
	<div class="pa-scroll" role="region" tabindex="0" aria-labelledby={headingId}>
		<table class="pa-table pa-table-ballots">
			<caption class="pa-hidden">The ballots, a row for each ballot group</caption>
			<thead>
				<tr>
					<th scope="col">Ballots</th>
					{#each { length: places }, index (index)}
						<th scope="col">{placeInWords(index + 1)}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as { count, cells }, row (row)}
					<tr>
						<th scope="row">{count}</th>
						{#each cells as cell, index (index)}<td>{cell}</td>{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{:else}
	<ul class="pa-ballot">
		{#each shown as { count, ballot }, index (index)}
			<li class="pa-share">
				<strong>{shareInWords(count, total)}</strong>
				<svg class="pa-share-bar" aria-hidden="true">
					<rect width={percentage(count)} height="100%" />
				</svg>
				<p>{ballotInWords(ballot)}</p>
			</li>
		{/each}
	</ul>
{/if}
{#if isLong}
	<div class="pa-actions">
		<button
			class="pa-button pa-button-quiet"
			type="button"
			bind:this={more}
			onclick={showMoreOrFewer}
		>
			{isWhole
				? 'Show fewer ballot groups'
				: `Show all ${ballots.length.toLocaleString('en-AU')} ballot groups`}
		</button>
	</div>
{/if}
