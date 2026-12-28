<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import type { EnteredBallots } from '../../src/entered-ballots.ts';
	import BallotEditor from './BallotEditor.svelte';

	const entered: EnteredBallots = {
		options: [
			{ id: '1', name: 'Beach' },
			{ id: '2', name: 'Forest' },
			{ id: '3', name: 'Forest' },
		],
		groups: [
			{ id: '1', count: '6', marks: { 1: '1', 2: '2', 3: '3' } },
			{ id: '2', count: 'four', marks: { 1: '2', 2: '2', 3: '1' } },
		],
		lastId: 3,
	};
	const errors = new Map([
		['option-3', 'Another option has this name'],
		['ballots-2', 'Enter a whole number, such as 12'],
		['ballots-2-option-1', '2 is used twice'],
		['ballots-2-option-2', '2 is used twice'],
	]);

	const { Story } = preview.meta({
		title: 'Ballots/BallotEditor',
		component: BallotEditor,
		parameters: { layout: 'padded' },
		args: {
			level: 3,
			limits: {
				options: { most: 10, reached: 'That’s the most options there can be: 10' },
				groups: { most: 2, reached: 'That’s the most ballot groups there can be: 2' },
			},
		},
	});
</script>

<Story name="Example" args={{ ballots: entered, errors }} />

<Story
	name="Nothing filled in"
	args={{
		ballots: {
			options: [
				{ id: '1', name: '' },
				{ id: '2', name: '' },
			],
			groups: [{ id: '1', count: '', marks: {} }],
			lastId: 2,
		},
		errors: new Map(),
	}}
/>
