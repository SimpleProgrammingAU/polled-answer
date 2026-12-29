<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
What every page shares: the design system's styles, the header, and the footer with its links.
-->
<script lang="ts">
	import '@polledanswer/design-system/tokens.css';
	import '@polledanswer/design-system/components.css';

	import SiteFooter from '@polledanswer/design-system/SiteFooter.svelte';
	import SiteHeader from '@polledanswer/design-system/SiteHeader.svelte';
	import { page as here } from '$app/state';
	import type { Snippet } from 'svelte';

	import { labels } from '../words.ts';

	interface Props {
		/** The page. */
		readonly children: Snippet;
	}

	const { children }: Props = $props();
</script>

<SiteHeader />
<main>{@render children()}</main>
<SiteFooter links={[{ href: '/ai', label: labels.ai, isCurrent: here.route.id === '/ai' }]} />
