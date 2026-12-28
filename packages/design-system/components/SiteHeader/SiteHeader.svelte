<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The top of every page: the logo and the name, and links to the site's main parts.
-->
<script lang="ts">
	import Logo from '../Logo/Logo.svelte';

	interface Props {
		/** Where the home page is, which the logo and the name lead to. */
		readonly homeHref?: string;
		/** The site's main parts, in order, and which of them the visitor is on. Give five at most, and none on a ballot. */
		readonly links?: readonly {
			readonly href: string;
			readonly label: string;
			readonly isCurrent?: boolean;
		}[];
	}

	const { homeHref = '/', links = [] }: Props = $props();
</script>

<header class="pa-header">
	<div class="pa-wrap pa-header-row">
		<a class="pa-home" href={homeHref}>
			<Logo />
			Polled Answer
		</a>
		{#if links.length > 0}
			<nav class="pa-nav" aria-label="Main">
				{#each links as { href, label, isCurrent } (href)}<a
						{href}
						aria-current={isCurrent ? 'page' : undefined}
					>
						{label}
					</a>{/each}
			</nav>
		{/if}
	</div>
</header>
