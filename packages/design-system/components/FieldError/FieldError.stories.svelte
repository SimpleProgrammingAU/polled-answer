<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import FieldError from './FieldError.svelte';

	const { Story } = preview.meta({
		title: 'Forms/FieldError',
		component: FieldError,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" args={{ id: 'example-error', message: '2 is used twice' }} />
