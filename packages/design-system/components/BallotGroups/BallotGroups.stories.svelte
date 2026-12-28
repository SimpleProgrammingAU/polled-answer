<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import type { BallotGroup } from '../../src/ballots.ts';
	import BallotGroups from './BallotGroups.svelte';

	const ballots: readonly BallotGroup[] = [
		{ count: 18, ballot: ['Platypus', 'Echidna', 'Galah', 'Kookaburra', 'Wombat'] },
		{ count: 12, ballot: ['Wombat', 'Galah', 'Echidna', 'Kookaburra', 'Platypus'] },
		{ count: 10, ballot: ['Kookaburra', 'Wombat', 'Galah', 'Echidna', 'Platypus'] },
		{ count: 9, ballot: ['Echidna', 'Kookaburra', 'Galah', 'Wombat', 'Platypus'] },
		{ count: 4, ballot: ['Galah', 'Wombat', 'Echidna', 'Kookaburra', 'Platypus'] },
		{ count: 2, ballot: ['Galah', 'Kookaburra', 'Echidna', 'Wombat', 'Platypus'] },
	];
	const manyBallots = Array.from({ length: 21 }, (_, index) => {
		return {
			count: 21 - index,
			ballot: ['Wombat', 'Galah'],
		};
	});

	const { Story } = preview.meta({
		title: 'Ballots/BallotGroups',
		component: BallotGroups,
		parameters: { layout: 'padded' },
		args: { headingId: 'heading' },
	});
</script>

<Story name="Example" args={{ ballots }} />

<Story name="A list" args={{ ballots, view: 'list' }} />

<Story name="A table" asChild>
	<h2 class="pa-heading" id="table-heading">Each student ranks all five animals.</h2>
	<BallotGroups {ballots} view="table" headingId="table-heading" />
</Story>

<Story name="Bars" args={{ ballots, view: 'bars' }} />

<Story name="A long list" args={{ ballots: manyBallots, view: 'list' }} />

<Story
	name="Shared ranks, and options left out"
	args={{
		ballots: [
			{ count: 1200, ballot: [['Wombat', 'Galah'], 'Echidna'] },
			{ count: 1, ballot: ['Galah'] },
		],
		view: 'bars',
	}}
/>
