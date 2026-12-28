<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Something the visitor should know, in a box that stands apart from the page.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	import { headingTag, type HeadingLevel } from '../../src/heading.ts';
	import Icon from '../Icon/Icon.svelte';

	interface Props {
		/** Whether it's information, a warning or an error. */
		readonly kind?: 'information' | 'warning' | 'error';
		/** What it's about, in a few words. */
		readonly heading: string;
		/** Its heading's place in the page's outline. */
		readonly level?: HeadingLevel;
		/** Whether it takes the keyboard's focus when it appears, because it needs an answer. An error that doesn't is read out as an alert. */
		readonly takesFocus?: boolean;
		/** The rest of what it says, in paragraphs, then any buttons. */
		readonly children: Snippet;
	}

	const {
		kind = 'information',
		heading,
		level = 2,
		takesFocus = false,
		children,
	}: Props = $props();

	const headingId = $props.id();
	const icons = {
		information: 'info',
		warning: 'octagon-alert',
		error: 'triangle-alert',
	} as const;
	const role = $derived(takesFocus ? 'group' : kind === 'error' ? 'alert' : undefined);

	function focusOn(box: HTMLElement): void {
		if (takesFocus) {
			box.focus();
		}
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (it can only be focused by the page, which gives it a role and a name when it does) -->
<div
	class={['pa-notice', kind !== 'information' && `pa-notice-${kind}`]}
	{role}
	tabindex={takesFocus ? -1 : undefined}
	aria-labelledby={takesFocus ? headingId : undefined}
	{@attach focusOn}
>
	<Icon name={icons[kind]} />
	<div>
		<svelte:element
			this={headingTag(level)}
			class="pa-subheading"
			id={takesFocus ? headingId : undefined}
		>
			{heading}
		</svelte:element>
		{@render children()}
	</div>
</div>
