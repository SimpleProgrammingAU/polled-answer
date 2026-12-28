<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Icon from './Icon.svelte';

	const icons = [
		['arrow-up', 'Moves something up a list'],
		['arrow-down', 'Moves something down a list'],
		['chevron-down', 'Opens a list to choose from'],
		['plus', 'Adds something'],
		['info', 'Heads an information notice'],
		['octagon-alert', 'Heads a warning'],
		['triangle-alert', 'Heads an error'],
	] as const;

	const { Story } = preview.meta({
		title: 'Page/Icon',
		component: Icon,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" asChild>
	<ul class="pa-stack">
		{#each icons as [name, use] (name)}
			<li class="pa-choices"><Icon {name} /><span><strong>{name}</strong> {use}</span></li>
		{/each}
	</ul>
</Story>
