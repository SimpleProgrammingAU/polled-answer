<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Radio from './Radio.svelte';

	const { Story } = preview.meta({
		title: 'Forms/Radio',
		component: Radio,
		parameters: { layout: 'padded' },
	});
</script>

<Story
	name="Example"
	args={{
		question: 'Which order should the options be in?',
		choices: [
			{ value: 'poll', label: 'The poll’s order' },
			{ value: 'names', label: 'A to Z' },
			{ value: 'random', label: 'A new order each time' },
		],
		value: 'poll',
		onPick: () => {
			// The browser marks what's picked, and nothing else here depends on it.
		},
	}}
/>
