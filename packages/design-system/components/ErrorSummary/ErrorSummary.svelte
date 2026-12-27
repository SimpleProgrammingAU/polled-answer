<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Everything that has to be fixed before going on, at the top of the form.
-->
<script lang="ts">
	import type { HeadingLevel } from '../../src/heading.ts';
	import Notice from '../Notice/Notice.svelte';

	interface Props {
		/** How many things there are to fix, in words. */
		readonly heading: string;
		/** Its heading's place in the page's outline. */
		readonly level?: HeadingLevel;
		/** What's wrong, in the page's order: the `id` of each field, and its error. */
		readonly problems: readonly { readonly field: string; readonly message: string }[];
	}

	const { heading, level = 2, problems }: Props = $props();

	// The browser would put the field at the very top of the screen, with its label above that, and its `id` in the address.
	function goTo(event: MouseEvent, id: string): void {
		event.preventDefault();
		const field = document.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
		field?.scrollIntoView({ block: 'center' });
		field?.focus({ preventScroll: true });
	}
</script>

<Notice kind="error" {heading} {level} takesFocus>
	<ul class="pa-notice-links">
		{#each problems as { field, message } (field)}
			<li>
				<a
					class="pa-link pa-link-alone"
					href="#{field}"
					onclick={(event) => {
						goTo(event, field);
					}}
				>
					{message}
				</a>
			</li>
		{/each}
	</ul>
</Notice>
