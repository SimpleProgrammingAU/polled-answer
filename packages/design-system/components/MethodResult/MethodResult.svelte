<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
One voting method's result, in a box.
-->
<script lang="ts">
	import { headingTag, headingTagWithin, type HeadingLevel } from '../../src/heading.ts';
	import Option from '../Option/Option.svelte';

	interface Props {
		/** The voting method's name, with how many seats it filled when there are several. */
		readonly name: string;
		/** The options it elected, in the result's order. */
		readonly elected: readonly string[];
		/** Every option, in the poll's order. */
		readonly options: readonly string[];
		/** What to say about a tie that the lot order broke, when it broke one. */
		readonly tie?: string;
		/** The option that the visitor is following. */
		readonly followed?: string;
		/** Where the voting method's rules are. */
		readonly href: string;
		/** Its heading's place in the page's outline. */
		readonly level?: HeadingLevel;
	}

	const { name, elected, options, tie, followed, href, level = 2 }: Props = $props();

	const others = $derived(options.filter((option) => !elected.includes(option)));
</script>

{#snippet names(shown: readonly string[])}
	{#each shown as option, index (index)}
		<li><Option name={option} isFollowed={option === followed} /></li>
	{/each}
{/snippet}

<article class="pa-panel pa-result">
	<svelte:element this={headingTag(level)} class="pa-subheading">{name}</svelte:element>
	<div class="pa-elected">
		{#if elected.length > 1}
			<svelte:element this={headingTagWithin(level)} class="pa-list-heading">
				Elected, in this order
			</svelte:element>
			<ol>{@render names(elected)}</ol>
		{:else}
			<svelte:element this={headingTagWithin(level)} class="pa-list-heading">
				Elected
			</svelte:element>
			{#each elected as option (option)}
				<Option name={option} isFollowed={option === followed} />
			{/each}
		{/if}
	</div>
	{#if tie !== undefined}<p>{tie}</p>{/if}
	{#if others.length > 0}
		<div>
			<svelte:element this={headingTagWithin(level)} class="pa-list-heading">
				Not elected
			</svelte:element>
			<ul class="pa-others">{@render names(others)}</ul>
		</div>
	{/if}
	<a class="pa-link pa-link-alone" {href}>How it works<span class="pa-hidden">: {name}</span></a>
</article>
