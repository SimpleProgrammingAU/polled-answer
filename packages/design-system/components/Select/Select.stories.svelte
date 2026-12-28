<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Select from './Select.svelte';

	const { Story } = preview.meta({
		title: 'Forms/Select',
		component: Select,
		parameters: { layout: 'padded' },
	});
</script>

<Story
	name="Example"
	args={{
		label: 'Scenario',
		choices: [
			{
				label: 'Made-up ballots',
				choices: [
					{ value: 'same-ballots', label: 'Same ballots, different winners' },
					{ value: 'centre-squeeze', label: 'Centre squeeze' },
					{ value: 'condorcet-cycle', label: 'Condorcet cycle' },
					{ value: 'monotonicity-failure', label: 'Monotonicity failure' },
					{ value: 'spoiler-effect', label: 'Spoiler effect' },
				],
			},
			{
				label: 'Real elections',
				choices: [
					{ value: 'alaska-2022', label: 'Alaska special general election, 2022' },
					{ value: 'debian-2006', label: 'Debian Project Leader election, 2006' },
				],
			},
		],
		value: 'same-ballots',
	}}
/>

<Story
	name="Following an option"
	args={{
		label: 'Follow an option through every result',
		choices: [
			{ value: '', label: 'None' },
			{ value: 'Wombat', label: 'Wombat' },
			{ value: 'Galah', label: 'Galah' },
		],
		value: 'Galah',
	}}
/>
