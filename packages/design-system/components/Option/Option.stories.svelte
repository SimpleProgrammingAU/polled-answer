<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Select from '../Select/Select.svelte';
	import Option from './Option.svelte';

	const names = ['Wombat', 'Galah', 'Echidna'];

	const { Story } = preview.meta({
		title: 'Counting/Option',
		component: Option,
		parameters: { layout: 'padded' },
	});
</script>

<script lang="ts">
	let followed = $state('Galah');
</script>

<Story name="Example" asChild>
	<main class="pa-example">
		<Select
			label="Follow an option through every result"
			choices={[
				{ value: '', label: 'None' },
				...names.map((name) => ({ value: name, label: name })),
			]}
			bind:value={followed}
		/>
		<ul class="pa-others">
			{#each names as name (name)}
				<li><Option {name} isFollowed={name === followed} /></li>
			{/each}
		</ul>
	</main>
</Story>

<Story name="Followed" args={{ name: 'Galah', isFollowed: true }} />
