<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The name, with a box that stands in for the logo until there is one.
-->
<script lang="ts">
	interface Props {
		/** Where the home page is. */
		readonly href?: string;
	}

	const { href = '/' }: Props = $props();
</script>

<a class="pa-logo" {href}><span class="pa-logo-mark" aria-hidden="true"></span>Polled Answer</a>
