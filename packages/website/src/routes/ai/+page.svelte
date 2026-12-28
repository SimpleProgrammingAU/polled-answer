<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The page about AI: why the logo is temporary, and how AI is used in Polled Answer. The rules are Simple Programming's, so it links to them and doesn't repeat them. The logo's section goes when a person has designed the final one.
-->
<script lang="ts">
	import Logo from '@polledanswer/design-system/Logo.svelte';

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
			<Paragraphs words={page.temporaryLogo.introduction} />
			<Logo isLarge />
			<ul class="pa-points">
				{#each page.temporaryLogo.points as point (point)}
					<li>{point}</li>
				{/each}
			</ul>
		</div>
	</div>
</section>
<section class="pa-section">
	<div class="pa-wrap pa-columns">
		<h2 class="pa-heading">{labels.howAiIsUsed}</h2>
		<div class="pa-stack">
			<Paragraphs words={page.howAiIsUsed} />
			<p class="pa-text">
				{page.aiStatement.before}<a
					class="pa-link"
					href="https://simpleprogramming.com.au/ai-ethics"
				>
					{page.aiStatement.link}
				</a>{page.aiStatement.after}
			</p>
		</div>
	</div>
</section>
