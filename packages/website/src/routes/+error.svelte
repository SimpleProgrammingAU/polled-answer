<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
What a visitor sees in place of a page that didn't load, such as when the connection drops as they follow a link.
-->
<script lang="ts">
	import Paragraphs from '../parts/Paragraphs.svelte';
	import { labels, page } from '../words.ts';
</script>

<svelte:head>
	<title>{labels.notLoaded} – {labels.site}</title>
</svelte:head>

<section class="pa-section">
	<div class="pa-wrap pa-stack">
		<h1 class="pa-title">{labels.notLoaded}</h1>
		<Paragraphs words={page.notLoaded} />
		<div class="pa-actions">
			<button
				class="pa-button"
				type="button"
				onclick={() => {
					location.reload();
				}}
			>
				{labels.tryAgain}
			</button>
		</div>
	</div>
</section>
