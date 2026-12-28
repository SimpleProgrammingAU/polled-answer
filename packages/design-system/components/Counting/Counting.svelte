<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
A count that's still going, for when it takes longer than a second.
-->
<script lang="ts">
	interface Props {
		/** What's being counted, or why it's taking longer. */
		readonly message: string;
	}

	const { message }: Props = $props();
</script>

<div class="pa-counting" role="status">
	<p><strong>{message}</strong></p>
	<div class="pa-counting-bar" aria-hidden="true"></div>
</div>
