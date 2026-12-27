<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import SiteHeader from './SiteHeader.svelte';

	const { Story } = preview.meta({ title: 'Page/SiteHeader', component: SiteHeader });
</script>

<Story
	name="Example"
	args={{
		homeHref: '#home',
		links: [
			{ href: '#compare', label: 'Compare', isCurrent: true },
			{ href: '#voting-methods', label: 'Voting methods' },
		],
	}}
/>

<Story name="On a ballot" args={{ homeHref: '#home' }} />
