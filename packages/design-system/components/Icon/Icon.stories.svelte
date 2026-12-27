<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Icon from './Icon.svelte';

	const { Story } = preview.meta({
		title: 'Page/Icon',
		component: Icon,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" args={{ name: 'plus' }} />
