<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The bottom of every page: who built the site, the Acknowledgement of Country, and the switch between light and dark.
-->
<script lang="ts">
	import { onMount } from 'svelte';

	import { rememberTheme, shownTheme, showTheme, type Theme } from '../../src/theme.ts';

	const choices: readonly { readonly theme: Theme; readonly label: string }[] = [
		{ theme: 'device', label: 'Device' },
		{ theme: 'light', label: 'Light' },
		{ theme: 'dark', label: 'Dark' },
	];

	let picked = $state<Theme>('device');

	// The page is built with the switch on Device. By the time it runs in a browser, it's already in the colours that the visitor picked before.
	onMount(() => {
		picked = shownTheme(document.documentElement);
	});

	function pick(theme: Theme): void {
		picked = theme;
		showTheme(theme, document.documentElement);
		rememberTheme(theme, () => localStorage);
	}
</script>

<footer class="pa-footer">
	<div class="pa-wrap pa-footer-row">
		<p class="pa-text">
			Built by <a class="pa-link" href="https://simpleprogramming.com.au">
				Simple Programming
			</a> on Wadawurrung Country, on land never ceded. Always was, always will be Aboriginal land.
		</p>
		<fieldset>
			<legend class="pa-label">Colours</legend>
			<div class="pa-segments">
				{#each choices as { theme, label } (theme)}<label>
						<input
							class="pa-dot"
							type="radio"
							name="theme"
							checked={theme === picked}
							onchange={() => {
								pick(theme);
							}}
						/>{label}
					</label>{/each}
			</div>
		</fieldset>
	</div>
</footer>
