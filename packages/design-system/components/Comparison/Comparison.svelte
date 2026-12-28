<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Several voting methods' results for the same ballots, side by side.
-->
<script module lang="ts">
	/** What one voting method made of the ballots. */
	export interface ComparedResult {
		/** The voting method's name. */
		readonly name: string;
		/** The options it elected, in the result's order. */
		readonly elected: readonly string[];
		/** What to say about a tie that the lot order broke, when it broke one. */
		readonly tie?: string;
		/** Where the voting method's rules are. */
		readonly href: string;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	import { ballotInWords } from '../../src/ballots.ts';
	import { headingTag } from '../../src/heading.ts';
	import MethodResult from '../MethodResult/MethodResult.svelte';

	interface Props {
		/** What the results are from, with how many ballots there are. */
		readonly heading: string;
		/** The heading's `id`, by which a page moves the focus to it when the count finishes. */
		readonly id: string;
		/** The `id` of the heading over the ballots, when the page has more than one set of them. The results are named after both headings then, so that a screen reader can tell two sets' results apart. */
		readonly ballotsId?: string;
		/** Its heading's place in the page's outline. */
		readonly level?: 2 | 3;
		/** The results, in the order that the page says they're in. */
		readonly results: readonly ComparedResult[];
		/** Every option, in the poll's order. */
		readonly options: readonly string[];
		/** The options in the order that breaks ties, which shows when it broke one. */
		readonly lotOrder: readonly string[];
		/** The option that the visitor is following. */
		readonly followed?: string;
		/** What goes between the heading and the results: how to read them, and the drop-down to follow an option with. */
		readonly children?: Snippet;
	}

	const {
		heading,
		id,
		ballotsId,
		level = 2,
		results,
		options,
		lotOrder,
		followed,
		children,
	}: Props = $props();
</script>

<section class="pa-stack" aria-labelledby={ballotsId === undefined ? id : `${id} ${ballotsId}`}>
	<svelte:element this={headingTag(level)} class="pa-heading" {id} tabindex="-1">
		{heading}
	</svelte:element>
	{@render children?.()}
	{#if results.some(({ tie }) => tie !== undefined)}
		<p><strong>Lot order:</strong> {ballotInWords(lotOrder)}</p>
	{/if}
	<div class="pa-results">
		{#each results as { name, elected, tie, href } (name)}
			<MethodResult
				{name}
				{elected}
				{options}
				{...tie === undefined ? {} : { tie }}
				{...followed === undefined ? {} : { followed }}
				{href}
				level={level === 2 ? 3 : 4}
			/>
		{/each}
	</div>
</section>
