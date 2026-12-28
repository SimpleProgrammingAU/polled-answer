<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Select from '../Select/Select.svelte';
	import Comparison from './Comparison.svelte';

	const animals = ['Platypus', 'Wombat', 'Kookaburra', 'Echidna', 'Galah'];

	const { Story } = preview.meta({
		title: 'Counting/Comparison',
		component: Comparison,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" asChild>
	<Comparison
		heading="Five results from the same 55 ballots"
		id="results"
		options={animals}
		lotOrder={animals}
		results={[
			{ name: 'Borda count', elected: ['Echidna'], href: '#borda' },
			{ name: 'Copeland', elected: ['Galah'], href: '#copeland' },
			{ name: 'Instant-runoff', elected: ['Kookaburra'], href: '#instant-runoff' },
			{ name: 'Ranked Pairs', elected: ['Galah'], href: '#ranked-pairs' },
			{ name: 'Schulze', elected: ['Galah'], href: '#schulze' },
		]}
		followed="Galah"
	>
		<p class="pa-text">
			The voting methods are A to Z. Each result puts the elected option first, then the rest
			in the poll’s order.
		</p>
		<Select
			label="Follow an option through every result"
			choices={[
				{ value: '', label: 'None' },
				...animals.map((name) => ({ value: name, label: name })),
			]}
			value="Galah"
		/>
	</Comparison>
</Story>

<Story
	name="A tie that the lot order broke"
	args={{
		heading: 'Results from these 9 ballots',
		id: 'tied-results',
		options: ['Pizza', 'Curry', 'Sushi'],
		lotOrder: ['Pizza', 'Curry', 'Sushi'],
		results: [
			{
				name: 'Copeland',
				elected: ['Pizza'],
				tie: 'The lot order broke a tie in this count.',
				href: '#copeland',
			},
			{ name: 'Schulze', elected: ['Curry'], href: '#schulze' },
		],
	}}
/>
