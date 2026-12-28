<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Asks before the visitor's own ballots are lost, with what would go. There's nothing here until `isAsking`.
-->
<script lang="ts">
	import type { HeadingLevel } from '@polledanswer/design-system/heading.ts';
	import Notice from '@polledanswer/design-system/Notice.svelte';
	import { tick } from 'svelte';

	import { labels, messages } from '../words.ts';

	interface Props {
		/** Whether it's asking. The visitor's answer ends it. */
		isAsking: boolean;
		/** What's about to happen. */
		readonly heading: string;
		/** That heading's place in the page's outline. */
		readonly level: HeadingLevel;
		/** How many ballot groups would go. */
		readonly groups: number;
		/** The button that goes ahead. */
		readonly confirm: string;
		/** Runs when the visitor goes ahead. */
		readonly onConfirm: () => void;
		/** The button that asked, which gets the focus back when they keep their ballots. It can be away from the page until then. */
		readonly askedBy: HTMLButtonElement | undefined;
	}

	let {
		isAsking = $bindable(),
		heading,
		level,
		groups,
		confirm,
		onConfirm,
		askedBy,
	}: Props = $props();

	function goAhead(): void {
		isAsking = false;
		onConfirm();
	}

	async function keep(): Promise<void> {
		isAsking = false;
		await tick();
		askedBy?.focus();
	}
</script>

{#if isAsking}
	<Notice kind="warning" {heading} {level} takesFocus>
		{#if groups > 0}
			<p>{messages.aboutToLose(groups)}</p>
		{/if}
		<div class="pa-actions">
			<button class="pa-button" type="button" onclick={goAhead}>{confirm}</button>
			<button class="pa-button pa-button-quiet" type="button" onclick={keep}>
				{labels.keep}
			</button>
		</div>
	</Notice>
{/if}
