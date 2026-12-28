<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The bottom of every page: who built the site, the Acknowledgement of Country, links to pages about the site, and the switch between light and dark.
-->
<script lang="ts">
	import { rememberTheme, shownTheme, showTheme, type Theme } from '../../src/theme.ts';

	interface Props {
		/** The pages about the site, in order, and which of them the visitor is on. */
		readonly links?: readonly {
			readonly href: string;
			readonly label: string;
			readonly isCurrent?: boolean;
		}[];
	}

	const { links = [] }: Props = $props();

	const choices: readonly { readonly theme: Theme; readonly label: string }[] = [
		{ theme: 'device', label: 'Device' },
		{ theme: 'light', label: 'Light' },
		{ theme: 'dark', label: 'Dark' },
	];

	const isInBrowser = typeof document !== 'undefined';

	// The page is built with the switch on Device. By the time this runs in a browser, the page is already in the colours that the visitor picked before.
	let shown = $state<Theme>(isInBrowser ? shownTheme(document.documentElement) : 'device');

	function pick(theme: Theme): void {
		shown = theme;
		showTheme(theme, document.documentElement);
		rememberTheme(theme, () => localStorage);
	}

	// A visitor can use the switch before this runs. What they picked is then on without having been built that way, until Svelte sets the switch to `shown`. `autocomplete` is off so that a choice the browser puts back, as when they go back to a page, isn't taken for a new one.
	function pickedAlready(): Theme | undefined {
		const picked = document.querySelector<HTMLInputElement>(
			'input[name="theme"]:checked:not([checked])',
		);
		return choices.find(({ theme }) => theme === picked?.value)?.theme;
	}

	const early = isInBrowser ? pickedAlready() : undefined;
	if (early !== undefined) {
		pick(early);
	}
</script>

<footer class="pa-footer">
	<div class="pa-wrap pa-footer-row">
		<div class="pa-footer-about">
			<p class="pa-text">
				Built by <a class="pa-link" href="https://simpleprogramming.com.au">
					Simple Programming
				</a> on Wadawurrung Country, on land never ceded. Always was, always will be Aboriginal
				land.
			</p>
			{#if links.length > 0}
				<div class="pa-footer-links">
					{#each links as { href, label, isCurrent } (href)}<a
							class="pa-link pa-link-alone"
							{href}
							aria-current={isCurrent ? 'page' : undefined}
						>
							{label}
						</a>{/each}
				</div>
			{/if}
		</div>
		<fieldset>
			<legend class="pa-label">Colours</legend>
			<div class="pa-segments">
				{#each choices as { theme, label } (theme)}<label>
						<input
							class="pa-dot"
							type="radio"
							name="theme"
							value={theme}
							autocomplete="off"
							checked={theme === shown}
							onchange={() => {
								pick(theme);
							}}
						/>{label}
					</label>{/each}
			</div>
		</fieldset>
	</div>
</footer>
