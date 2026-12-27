<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Shows a component's example.html as the page it is, as tall as what's on it.
-->
<script lang="ts">
	import { showTheme, type Theme } from '../src/theme.ts';

	interface Props {
		/** The component's name. */
		readonly name: string;
		/** How tall the example says it is, until it has loaded. */
		readonly height: number;
		/** The colours to show it in. */
		readonly theme: Theme;
	}

	const { name, height, theme }: Props = $props();

	let frame = $state<HTMLIFrameElement>();
	let page = $state<HTMLElement>();
	let measured = $state<number>();

	$effect(() => {
		if (page !== undefined) {
			showTheme(theme, page);
		}
	});

	$effect(() => {
		if (page === undefined) {
			return;
		}
		const { body } = page.ownerDocument;
		const observer = new ResizeObserver(() => {
			measured = Math.ceil(body.getBoundingClientRect().height);
		});
		observer.observe(body);
		return () => {
			observer.disconnect();
		};
	});
</script>

<iframe
	class="example-frame"
	src="design-system/components/{name}/example.html"
	title="{name}’s example"
	height={measured ?? height}
	bind:this={frame}
	onload={() => {
		page = frame?.contentDocument?.documentElement;
	}}
></iframe>
