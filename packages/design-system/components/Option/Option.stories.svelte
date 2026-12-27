<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Option from './Option.svelte';

	const { Story } = preview.meta({
		title: 'Counting/Option',
		component: Option,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" args={{ name: 'Wombat' }} />

<Story name="Followed" args={{ name: 'Galah', isFollowed: true }} />
