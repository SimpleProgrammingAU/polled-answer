<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
Options and ballots for a visitor to fill in, with ballots that are exactly alike filled in once.
-->
<script module lang="ts">
	/** The most of something that there can be. */
	export interface Limit {
		/** How many. */
		readonly most: number;
		/** What to say in place of the button that adds one, once there are that many. */
		readonly reached: string;
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';

	import {
		addGroup,
		addOption,
		countField,
		groupLabel,
		markField,
		nameField,
		optionLabel,
		removeGroup,
		removeOption,
		type EnteredBallots,
	} from '../../src/entered-ballots.ts';
	import { headingTag, headingTagWithin, type HeadingLevel } from '../../src/heading.ts';
	import FieldError from '../FieldError/FieldError.svelte';
	import Icon from '../Icon/Icon.svelte';

	interface Props {
		/** What's entered so far, which the editor changes. */
		ballots: EnteredBallots;
		/** The place of its headings in the page's outline. */
		readonly level: HeadingLevel;
		/** What's wrong with each field, by its `id`. */
		readonly errors: ReadonlyMap<string, string>;
		/** The most options and ballot groups there can be. */
		readonly limits: { readonly options: Limit; readonly groups: Limit };
		/** Runs when the visitor leaves an option's name, or a whole ballot group, with the `id` of each of its fields. When they leave by pressing something, it runs after the press, so what it adds to the page can't move what's pressed. A group is left as a whole because its numbers depend on each other. */
		readonly onLeave?: (fields: readonly string[]) => void;
	}

	let { ballots = $bindable(), level, errors, limits, onLeave }: Props = $props();

	const fewestOptions = 2;

	async function focusOn(id: string): Promise<void> {
		await tick();
		document.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus();
	}

	function removeButton(field: string): string {
		return `remove-${field}`;
	}

	// The focus goes to the button that takes the pressed one's place, or the last one. When no button is left, it goes to the one that adds.
	async function focusAfterRemoving(
		index: number,
		left: readonly { readonly field: string }[],
		canRemoveMore: boolean,
		addButton: string,
	): Promise<void> {
		const next = left[Math.min(index, left.length - 1)];
		await focusOn(canRemoveMore && next !== undefined ? removeButton(next.field) : addButton);
	}

	// What the visitor leaves by pressing something waits until the press is over. An error that comes up during it would move the pressed button away, and nothing would happen.
	let isPressing = false;
	const left: (readonly string[])[] = [];

	function leave(fields: readonly string[]): void {
		if (isPressing) {
			left.push(fields);
		} else {
			onLeave?.(fields);
		}
	}

	function endPress(): void {
		isPressing = false;
		// The click comes straight after the button is let go.
		setTimeout(() => {
			for (const fields of left.splice(0)) {
				onLeave?.(fields);
			}
		}, 0);
	}

	function leaveGroup(
		{ currentTarget, relatedTarget }: FocusEvent,
		fields: readonly string[],
	): void {
		const isInside =
			currentTarget instanceof Node &&
			relatedTarget instanceof Node &&
			currentTarget.contains(relatedTarget);
		if (!isInside) {
			leave(fields);
		}
	}

	const options = $derived(
		ballots.options.map((option, index) => {
			return {
				option,
				field: nameField(option.id),
				label: optionLabel(index),
			};
		}),
	);
	const groups = $derived(
		ballots.groups.map((group, index) => {
			return {
				group,
				field: countField(group.id),
				label: groupLabel(index),
				boxes: options.map(({ option, label }) => {
					return {
						id: option.id,
						field: markField(group.id, option.id),
						name: option.name.trim() === '' ? label : option.name,
					};
				}),
			};
		}),
	);
	const canRemoveOption = $derived(ballots.options.length > fewestOptions);
	const canRemoveGroup = $derived(ballots.groups.length > 1);

	function described(field: string): { 'aria-invalid'?: 'true'; 'aria-describedby'?: string } {
		return errors.has(field)
			? { 'aria-invalid': 'true', 'aria-describedby': `${field}-error` }
			: {};
	}
</script>

{#snippet error(field: string)}
	{#if errors.has(field)}
		<FieldError id="{field}-error" message={errors.get(field) ?? ''} />
	{/if}
{/snippet}

{#snippet remove(field: string, what: string, onclick: () => Promise<void>)}
	<button
		class="pa-button pa-button-quiet pa-button-small"
		type="button"
		id={removeButton(field)}
		{onclick}
	>
		Remove<span class="pa-hidden"> {what}</span>
	</button>
{/snippet}

{#snippet add(id: string, label: string, onclick: () => Promise<void>)}
	<div class="pa-actions">
		<button class="pa-button pa-button-quiet" type="button" {id} {onclick}>
			<Icon name="plus" />{label}
		</button>
	</div>
{/snippet}

<svelte:window
	onmousedowncapture={() => {
		isPressing = true;
	}}
	onmouseup={endPress}
	ondragend={endPress}
/>

<div class="pa-columns">
	<div class="pa-stack">
		<svelte:element this={headingTag(level)} class="pa-subheading">Options</svelte:element>
		<div class="pa-names">
			{#each options as { option, field, label }, index (option.id)}
				<div class="pa-name-row">
					<label class="pa-label" for={field}>{label}</label>
					{@render error(field)}
					<input
						class="pa-input"
						id={field}
						type="text"
						autocomplete="off"
						maxlength="100"
						{...described(field)}
						bind:value={option.name}
						onblur={() => {
							leave([field]);
						}}
					/>
					{#if canRemoveOption}
						{@render remove(field, label, async () => {
							removeOption(ballots, option.id);
							await focusAfterRemoving(index, options, canRemoveOption, 'add-option');
						})}
					{/if}
				</div>
			{/each}
		</div>
		{#if options.length < limits.options.most}
			{@render add('add-option', 'Add an option', async () => {
				await focusOn(addOption(ballots));
			})}
		{:else}
			<p class="pa-hint">{limits.options.reached}</p>
		{/if}
	</div>
	<div class="pa-stack">
		<svelte:element this={headingTag(level)} class="pa-subheading">Ballots</svelte:element>
		<ul class="pa-editor">
			{#each groups as { group, field, label, boxes }, index (group.id)}
				<li>
					<div
						class="pa-panel"
						role="group"
						aria-labelledby="{field}-heading"
						onfocusout={(event) => {
							leaveGroup(event, [field, ...boxes.map((box) => box.field)]);
						}}
					>
						<div class="pa-editor-count">
							<svelte:element
								this={headingTagWithin(level)}
								class="pa-editor-name"
								id="{field}-heading"
							>
								{label}
							</svelte:element>
							{#if canRemoveGroup}
								{@render remove(field, label, async () => {
									removeGroup(ballots, group.id);
									await focusAfterRemoving(
										index,
										groups,
										canRemoveGroup,
										'add-group',
									);
								})}
							{/if}
							<label class="pa-label" for={field}>How many ballots</label>
							{@render error(field)}
							<input
								class="pa-input"
								id={field}
								type="text"
								inputmode="numeric"
								autocomplete="off"
								{...described(field)}
								bind:value={group.count}
							/>
						</div>
						<div>
							{#each boxes as box (box.id)}
								<div class="pa-box-row">
									<input
										class="pa-box"
										id={box.field}
										type="text"
										inputmode="numeric"
										autocomplete="off"
										placeholder=" "
										{...described(box.field)}
										bind:value={
											() => group.marks[box.id] ?? '',
											(mark) => {
												group.marks[box.id] = mark;
											}
										}
									/>
									<label class="pa-option-name" for={box.field}>{box.name}</label>
									{@render error(box.field)}
								</div>
							{/each}
						</div>
					</div>
				</li>
			{/each}
		</ul>
		{#if groups.length < limits.groups.most}
			{@render add('add-group', 'Add a ballot group', async () => {
				await focusOn(addGroup(ballots));
			})}
		{:else}
			<p class="pa-hint">{limits.groups.reached}</p>
		{/if}
	</div>
</div>
