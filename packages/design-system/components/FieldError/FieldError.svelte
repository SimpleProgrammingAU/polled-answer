<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
What's wrong with one field, beside it.
-->
<script lang="ts">
	import Icon from '../Icon/Icon.svelte';

	interface Props {
		/** Its `id`, for the field's `aria-describedby`. */
		readonly id: string;
		/** What to do, or which rule is broken. */
		readonly message: string;
	}

	const { id, message }: Props = $props();
</script>

<p class="pa-field-error" {id}><Icon name="triangle-alert" />{message}</p>
