<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Asks before the visitor's own ballots are lost, with what would go.
-->
<script lang="ts">
	import type { HeadingLevel } from '@polledanswer/design-system/heading.ts';
	import Notice from '@polledanswer/design-system/Notice.svelte';

	import { labels, messages } from '../words.ts';

	interface Props {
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
		/** Runs when they keep their ballots. */
		readonly onKeep: () => void;
	}

	const { heading, level, groups, confirm, onConfirm, onKeep }: Props = $props();
</script>

<Notice kind="warning" {heading} {level} takesFocus>
	{#if groups > 0}
		<p>{messages.aboutToLose(groups)}</p>
	{/if}
	<div class="pa-actions">
		<button class="pa-button" type="button" onclick={onConfirm}>{confirm}</button>
		<button class="pa-button pa-button-quiet" type="button" onclick={onKeep}>
			{labels.keep}
		</button>
	</div>
</Notice>
