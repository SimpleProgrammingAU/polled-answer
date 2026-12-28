<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Credit from './Credit.svelte';

	const { Story } = preview.meta({
		title: 'Ballots/Credit',
		component: Credit,
		parameters: { layout: 'padded' },
	});
</script>

<Story
	name="Example"
	args={{
		credit: 'The Brisbane Birdwatchers',
		url: '#ballots',
		licence: {
			name: 'Creative Commons Attribution 4.0',
			url: '#licence',
			notice: 'Bird of the year 2025, by the Brisbane Birdwatchers.',
		},
		changes:
			'Polled Answer grouped the ballots that are the same, and left out the 12 that were blank.',
	}}
/>
