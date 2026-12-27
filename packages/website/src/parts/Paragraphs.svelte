<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The page's own words, in paragraphs.
-->
<script lang="ts">
	interface Props {
		/** The paragraphs, or the only one. */
		readonly words: string | readonly string[];
	}

	const { words }: Props = $props();
</script>

{#each [words].flat() as paragraph (paragraph)}
	<p class="pa-text">{paragraph}</p>
{/each}
