<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
A small picture beside words that say the same thing.
-->
<script lang="ts">
	interface Props {
		/** Which one, by the name of its file in `icons/`. */
		readonly name:
			| 'arrow-up'
			| 'arrow-down'
			| 'chevron-down'
			| 'plus'
			| 'info'
			| 'octagon-alert'
			| 'triangle-alert';
	}

	const { name }: Props = $props();
</script>

<svg class="pa-icon" data-icon={name} viewBox="0 0 24 24" aria-hidden="true">
	{#if name === 'arrow-up'}
		<path d="m5 12 7-7 7 7" />
		<path d="M12 19V5" />
	{:else if name === 'arrow-down'}
		<path d="M12 5v14" />
		<path d="m19 12-7 7-7-7" />
	{:else if name === 'chevron-down'}
		<path d="m6 9 6 6 6-6" />
	{:else if name === 'plus'}
		<path d="M5 12h14" />
		<path d="M12 5v14" />
	{:else if name === 'info'}
		<circle cx="12" cy="12" r="10" />
		<path d="M12 16v-4" />
		<path d="M12 8h.01" />
	{:else if name === 'octagon-alert'}
		<path d="M12 16h.01" />
		<path d="M12 8v4" />
		<path
			d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z"
		/>
	{:else}
		<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
		<path d="M12 9v4" />
		<path d="M12 17h.01" />
	{/if}
</svg>
