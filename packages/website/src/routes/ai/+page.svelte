<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The page about AI: why the logo is temporary, and how AI is used in Polled Answer. The rules are Simple Programming's, so it links to them and doesn't repeat them.
-->
<script lang="ts">
	import Paragraphs from '../../parts/Paragraphs.svelte';
	import { labels, page } from '../../words.ts';
</script>

<svelte:head>
	<title>{labels.ai} – {labels.site}</title>
</svelte:head>

<section class="pa-section">
	<div class="pa-wrap">
		<h1 class="pa-title">{labels.ai}</h1>
	</div>
</section>
<section class="pa-section">
	<div class="pa-wrap pa-columns">
		<h2 class="pa-heading">{labels.temporaryLogo}</h2>
		<div class="pa-stack">
			<Paragraphs words={page.temporaryLogo} />
		</div>
	</div>
</section>
<section class="pa-section">
	<div class="pa-wrap pa-columns">
		<h2 class="pa-heading">{labels.howAiIsUsed}</h2>
		<div class="pa-stack">
			<Paragraphs words={page.howAiIsUsed} />
			<a class="pa-link pa-link-alone" href="https://simpleprogramming.com.au/ai-ethics">
				{labels.aiStatement}
			</a>
		</div>
	</div>
</section>
