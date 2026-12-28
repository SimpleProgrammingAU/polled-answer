<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
A few choices, of which the visitor picks one.
-->
<script lang="ts" generics="Value extends string">
	interface Props {
		/** The question that the choices answer. */
		readonly question: string;
		/** The choices, in order. */
		readonly choices: readonly { readonly value: Value; readonly label: string }[];
		/** The `value` of what's picked. */
		readonly value: Value;
		/** Runs when the visitor picks one. The page then gives it back as the `value`. */
		readonly onPick: (value: Value) => void;
	}

	const name = $props.id();
	const { question, choices, value, onPick }: Props = $props();

	function pick(picked: Value): void {
		onPick(picked);
	}

	// A visitor can use the choices before this runs, on a page that was built ahead. What they picked is then on without having been built that way.
	function pickedAlready(): Value | undefined {
		const picked = document.querySelector<HTMLInputElement>(
			`input[name="${CSS.escape(name)}"]:checked:not([checked])`,
		);
		return choices.find((choice) => choice.value === picked?.value)?.value;
	}

	const early = typeof document === 'undefined' ? undefined : pickedAlready();
	if (early !== undefined) {
		pick(early);
	}
</script>

<fieldset>
	<legend class="pa-label">{question}</legend>
	<div class="pa-choices">
		{#each choices as choice (choice.value)}
			<label class="pa-choice">
				<input
					class="pa-dot"
					type="radio"
					{name}
					value={choice.value}
					autocomplete="off"
					checked={choice.value === value}
					onchange={() => {
						pick(choice.value);
					}}
				/>{choice.label}
			</label>
		{/each}
	</div>
</fieldset>
