<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Puts a story in a page's own styles, since the design system's classes work only inside `pa-page`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** The story. */
		readonly children: Snippet;
	}

	const { children }: Props = $props();
</script>

<div class="pa-page">{@render children()}</div>
