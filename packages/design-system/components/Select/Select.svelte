<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
A list to choose one thing from, when there are too many to show at once.
-->
<script module lang="ts">
	/** One thing to choose. */
	export interface Choice {
		/** What the choice is known by. */
		readonly value: string;
		/** Its words. */
		readonly label: string;
	}

	/** Choices under a heading of their own in the list. */
	export interface ChoiceGroup {
		/** The heading. */
		readonly label: string;
		/** The choices under it. */
		readonly choices: readonly Choice[];
	}
</script>

<script lang="ts">
	import Icon from '../Icon/Icon.svelte';

	interface Props {
		/** What's being chosen, above the list. */
		readonly label: string;
		/** The choices, in order, or groups of them. */
		readonly choices: readonly (Choice | ChoiceGroup)[];
		/** The `value` of what's chosen. */
		value: string;
		/** The list's `id`, when something else on the page names it. */
		readonly id?: string;
	}

	const ownId = $props.id();
	let { label, choices, value = $bindable(), id = ownId }: Props = $props();

	// A visitor can use the list before this runs, on a page that was built ahead. What they chose then isn't what the page was built with.
	function chosenAlready(): string | undefined {
		const list = document.querySelector<HTMLSelectElement>(`select#${CSS.escape(id)}`);
		const built = list?.querySelector<HTMLOptionElement>('option[selected]');
		return list?.value === built?.value ? undefined : list?.value;
	}

	// A choice can have the same words as another, or as a heading.
	function keyOf(each: Choice | ChoiceGroup): string {
		return 'choices' in each ? `under ${each.label}` : `choice ${each.value}`;
	}

	const early = typeof document === 'undefined' ? undefined : chosenAlready();
	if (early !== undefined) {
		value = early;
	}
</script>

{#snippet option(choice: Choice)}
	<option value={choice.value}>{choice.label}</option>
{/snippet}

<div class="pa-field">
	<label class="pa-label" for={id}>{label}</label>
	<div class="pa-select">
		<select {id} autocomplete="off" bind:value>
			{#each choices as each (keyOf(each))}
				{#if 'choices' in each}
					<optgroup label={each.label}>
						{#each each.choices as choice (choice.value)}
							{@render option(choice)}
						{/each}
					</optgroup>
				{:else}
					{@render option(each)}
				{/if}
			{/each}
		</select>
		<Icon name="chevron-down" />
	</div>
</div>
