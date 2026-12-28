<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The page for an address that has nothing at it. The server gives it for any such address, however deep.
-->
<script lang="ts">
	import Paragraphs from '../../parts/Paragraphs.svelte';
	import { labels, page } from '../../words.ts';
</script>

<svelte:head>
	<title>{labels.notFound} – {labels.site}</title>
</svelte:head>

<section class="pa-section">
	<div class="pa-wrap pa-stack">
		<h1 class="pa-title">{labels.notFound}</h1>
		<Paragraphs words={page.notFound} />
		<a class="pa-link pa-link-alone" href="/">{labels.compare}</a>
	</div>
</section>
