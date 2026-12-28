<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import SiteFooter from './SiteFooter.svelte';

	const { Story } = preview.meta({ title: 'Page/SiteFooter', component: SiteFooter });
</script>

<Story name="Example" args={{ links: [{ href: '#ai', label: 'AI ethics' }] }} />

<Story name="No links" />
