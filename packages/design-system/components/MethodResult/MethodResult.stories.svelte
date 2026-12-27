<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import MethodResult from './MethodResult.svelte';

	const { Story } = preview.meta({
		title: 'Counting/MethodResult',
		component: MethodResult,
		parameters: { layout: 'padded' },
		args: {
			options: ['Platypus', 'Wombat', 'Kookaburra', 'Echidna', 'Galah'],
			followed: 'Galah',
			href: '#how-it-works',
		},
	});
</script>

<Story name="Example" args={{ name: 'Instant-runoff', elected: ['Kookaburra'] }} />

<Story
	name="Several seats, and a tie"
	args={{
		name: 'Australian Senate STV, 2 seats',
		elected: ['Kookaburra', 'Platypus'],
		tie: 'The lot order broke a tie in this count.',
	}}
/>
