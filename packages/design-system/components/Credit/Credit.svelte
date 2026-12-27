<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Where a real election's ballots are from, and the terms they're shared under.
-->
<script lang="ts">
	import { headingTag, type HeadingLevel } from '../../src/heading.ts';

	interface Props {
		/** Who to credit for the ballots. */
		readonly credit: string;
		/** Where the original ballots are. */
		readonly url: string;
		/** The licence they're under, and the notice it asks every copy to carry, when it asks for one. */
		readonly licence: { readonly name: string; readonly url: string; readonly notice?: string };
		/** How the ballots here differ from the original. */
		readonly changes: string;
		/** Its heading's place in the page's outline. */
		readonly level?: HeadingLevel;
	}

	const { credit, url, licence, changes, level = 2 }: Props = $props();
</script>

<div>
	<svelte:element this={headingTag(level)} class="pa-list-heading">
		Where these ballots are from
	</svelte:element>
	<dl class="pa-credit">
		<div>
			<dt>Credit</dt>
			<dd><a class="pa-link" href={url}>{credit}</a></dd>
		</div>
		<div>
			<dt>Licence</dt>
			<dd>
				<a class="pa-link" href={licence.url}>{licence.name}</a>
				{#if licence.notice !== undefined}<p>{licence.notice}</p>{/if}
			</dd>
		</div>
		<div>
			<dt>Changes</dt>
			<dd>{changes}</dd>
		</div>
	</dl>
</div>
