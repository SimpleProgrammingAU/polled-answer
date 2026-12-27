<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The list of options, of which the visitor picks one to follow through every result.
-->
<script lang="ts">
	import Select from '@polledanswer/design-system/Select.svelte';

	import { labels } from '../words.ts';

	interface Props {
		/** Every option in the results. */
		readonly options: readonly string[];
		/** The option that's followed, or nothing at all. */
		followed: string;
	}

	let { options, followed = $bindable() }: Props = $props();
</script>

<Select
	label={labels.follow}
	choices={[
		{ value: '', label: labels.followNone },
		...options.map((option) => ({ value: option, label: option })),
	]}
	bind:value={followed}
/>
