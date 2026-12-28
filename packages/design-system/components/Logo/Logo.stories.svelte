<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Logo from './Logo.svelte';

	const { Story } = preview.meta({
		title: 'Page/Logo',
		component: Logo,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" />

<Story name="Large" args={{ isLarge: true }} />
