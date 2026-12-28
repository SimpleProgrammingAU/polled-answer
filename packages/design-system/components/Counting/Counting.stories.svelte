<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Counting from './Counting.svelte';

	const { Story } = preview.meta({
		title: 'Messages/Counting',
		component: Counting,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" args={{ message: 'Counting 55 ballots under five voting methods…' }} />
