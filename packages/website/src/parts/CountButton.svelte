<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The button that counts ballots, and what's in its place while they're counted and when they weren't.
-->
<script module lang="ts">
	import type { AskOptions, Failure } from '../count.ts';

	/** Results that are ready to show. */
	export interface Ready {
		/** Puts them on the page. It runs only when the count wasn't stopped, so that results never appear beside ballots they aren't from. */
		readonly show: () => void;
		/** The `id` of the heading over them, once they're on the page. */
		readonly shownAt: string;
	}

	/** What came of a count: its results, or why there are none. */
	export type Outcome = Ready | { readonly failure: Failure };

	// How long a count goes on before the page says so, in milliseconds. Most take less, and a message that comes and goes at once only distracts.
	const patience = 1000;
</script>

<script lang="ts">
	import Counting from '@polledanswer/design-system/Counting.svelte';
	import type { HeadingLevel } from '@polledanswer/design-system/heading.ts';
	import Notice from '@polledanswer/design-system/Notice.svelte';
	import { onDestroy, tick, type Snippet } from 'svelte';

	import { labels, messages } from '../words.ts';

	interface Props {
		/** The button's words. */
		readonly label: string;
		/** How many ballots are counted. */
		readonly ballots: number;
		/** What they are, in any words that change when they do. A count that's still going then stops, so that its results never appear beside other ballots. */
		readonly subject?: string;
		/** Counts them. */
		readonly count: (options: AskOptions) => Promise<Outcome>;
		/** Whether they can be counted, asked at each press. What to do about it is on the page when they can't. */
		readonly isReady?: () => boolean;
		/** Why the last count failed, when it did. */
		readonly failure?: Failure | undefined;
		/** The heading over a failure. */
		readonly heading?: string;
		/** That heading's place in the page's outline. */
		readonly level?: HeadingLevel;
		/** What to say of a failure. */
		readonly explain?: (failure: Failure) => string;
		/** More buttons, beside this one. */
		readonly children?: Snippet;
	}

	const {
		label,
		ballots,
		subject = '',
		count,
		isReady = () => true,
		failure,
		heading = labels.notCounted,
		level = 3,
		explain = (why) => messages.failures[why],
		children,
	}: Props = $props();

	let box = $state<HTMLElement>();
	let failed = $derived(failure);
	let progress = $state<string>();
	let finished = $state('');
	let current: AbortController | undefined;
	let asked = '';
	let slow: ReturnType<typeof setTimeout> | undefined;

	function isHere(): boolean {
		const { activeElement } = document;
		// Some browsers leave the focus on the page itself when a button is pressed with a mouse.
		return activeElement === document.body || box?.contains(activeElement) === true;
	}

	// The pressed button goes when the message comes, and the focus would go with it.
	async function say(message: string): Promise<void> {
		const wasHere = isHere();
		progress = message;
		await tick();
		if (wasHere) {
			box?.focus({ preventScroll: true });
		}
	}

	function stop(): void {
		current?.abort();
		current = undefined;
		clearTimeout(slow);
		progress = undefined;
	}

	// The results, or the button to try again, once they're on the page.
	function goTo(outcome: Outcome): void {
		const isFailure = 'failure' in outcome;
		const next = isFailure
			? box?.querySelector<HTMLElement>('.pa-button')
			: document.querySelector<HTMLElement>(`#${CSS.escape(outcome.shownAt)}`);
		next?.focus({ preventScroll: true });
		next?.scrollIntoView({ block: isFailure ? 'nearest' : 'start' });
	}

	async function start(): Promise<void> {
		if (current !== undefined || !isReady()) {
			return;
		}
		const asking = new AbortController();
		current = asking;
		asked = subject;
		finished = '';
		slow = setTimeout(() => {
			void say(messages.counting(ballots));
		}, patience);
		const outcome = await count({
			signal: asking.signal,
			onWait: (seconds) => {
				if (asking.signal.aborted) {
					return;
				}

				clearTimeout(slow);
				void say(messages.busy(seconds));
			},
		});
		if (asking.signal.aborted) {
			return;
		}
		const wasHere = isHere();
		stop();
		if ('failure' in outcome) {
			failed = outcome.failure;
		} else {
			failed = undefined;
			outcome.show();
			finished = messages.counted(ballots);
		}
		if (!wasHere) {
			return;
		}

		await tick();
		goTo(outcome);
	}

	$effect(() => {
		if (subject !== asked) {
			stop();
		}
	});

	onDestroy(stop);
</script>

<div class="pa-stack" tabindex="-1" role="group" aria-label={label} bind:this={box}>
	{#if progress === undefined}
		{#if failed !== undefined}
			<Notice kind="error" {heading} {level}>
				<p>{explain(failed)}</p>
			</Notice>
		{/if}
		<div class="pa-actions">
			<button class="pa-button" type="button" onclick={start}>
				{failed === undefined ? label : labels.tryAgain}
			</button>
			{@render children?.()}
		</div>
	{:else}
		<Counting message={progress} />
	{/if}
	<p class="pa-hidden" role="status">{finished}</p>
</div>
