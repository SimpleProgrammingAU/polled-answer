<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
An option's name, anywhere outside a ballot.
-->
<script lang="ts">
	interface Props {
		/** The option's name. */
		readonly name: string;
		/** Whether the visitor is following it, by the drop-down above. */
		readonly isFollowed?: boolean;
	}

	const { name, isFollowed = false }: Props = $props();
</script>

<span class={['pa-option', isFollowed && 'pa-option-followed']}>
	{name}{#if isFollowed}<span class="pa-hidden"> (following)</span>{/if}
</span>
