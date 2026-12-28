<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import ErrorSummary from './ErrorSummary.svelte';

	const { Story } = preview.meta({
		title: 'Forms/ErrorSummary',
		component: ErrorSummary,
		parameters: { layout: 'padded' },
	});
</script>

<Story
	name="Example"
	args={{
		heading: 'Two issues to resolve before the count',
		problems: [
			{ field: 't-count', message: 'Enter a whole number of ballots, such as 12' },
			{ field: 't-name', message: 'Give each option a name of its own' },
		],
	}}
/>
