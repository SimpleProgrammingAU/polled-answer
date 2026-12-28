<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
The scenarios: the one that the visitor picked, its ballots, and what each voting method makes of them.
-->
<script lang="ts">
	import {
		rememberBallotView,
		rememberedBallotView,
		type BallotView,
	} from '@polledanswer/design-system/ballot-view.ts';
	import { ballotsIn } from '@polledanswer/design-system/ballots.ts';
	import Select, { type Choice } from '@polledanswer/design-system/Select.svelte';
	import { goto } from '$app/navigation';
	import { page as here } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';

	import { countBallots, type AskOptions, type Counted } from '../count.ts';
	import type { BallotSet, PageScenario } from '../scenarios.ts';
	import { labels, page } from '../words.ts';
	import BallotSetPart from './BallotSetPart.svelte';
	import CountButton, { type Outcome } from './CountButton.svelte';
	import FollowSelect from './FollowSelect.svelte';
	import Paragraphs from './Paragraphs.svelte';

	interface Props {
		/** Every scenario, with the one that the page opens on first. */
		readonly scenarios: readonly [PageScenario, ...PageScenario[]];
		/** The `id` of the heading over the visitor's own ballots. */
		readonly myBallotsId: string;
		/** How many ballot groups of the visitor's own a copy would replace, or nothing when it would replace nothing they entered. */
		readonly replaces: number | undefined;
		/** Copies a ballot set to the visitor's own. */
		readonly onCopy: (ballotSet: BallotSet) => void;
	}

	const { scenarios, myBallotsId, replaces, onCopy }: Props = $props();

	const parameter = 'scenario';
	const opening = $derived(scenarios[0]);
	let picked = $state<string>();
	const scenario = $derived(scenarios.find(({ id }) => id === picked) ?? opening);
	// The scenario that the address names, or the opening one when it names none that there is. An address that share() wrote is in `shallow`, since the page is still the one that opened.
	const addressed = $derived.by(() => {
		const { searchParams } = here.shallow?.url ?? here.url;
		const named = searchParams.get(parameter);
		return scenarios.some(({ id }) => id === named) ? (named ?? opening.id) : opening.id;
	});
	let isStarted = false;

	// What came of each ballot set, by its `id`.
	const counted = new SvelteMap<string, Counted>();
	let followed = $state('');
	let view = $state<BallotView>('papers');

	const isAnyCounted = $derived([...counted.values()].some((each) => 'results' in each));
	const firstCounted = $derived(
		scenario.ballotSets.find(({ id }) => 'results' in (counted.get(id) ?? {})),
	);
	const options = $derived([
		...new Set(scenario.ballotSets.flatMap((ballotSet) => ballotSet.options)),
	]);
	// Every set of a scenario is the same people's ballots, so adding the sets up would count them more than once.
	const ballots = $derived(
		Math.max(...scenario.ballotSets.map((ballotSet) => ballotsIn(ballotSet.ballots))),
	);

	function inList(isReal: boolean): Choice[] {
		return scenarios
			.filter(({ dataset }) => (dataset !== undefined) === isReal)
			.map(({ id, name }) => ({ value: id, label: name }));
	}

	function show(id: string): void {
		picked = id;
		counted.clear();
		followed = '';
	}

	// Puts a scenario in the address, so that it can be shared. It isn't a new page, so Back still leaves this one.
	function share(id: string): void {
		const { pathname } = location;
		void goto(id === opening.id ? pathname : `${pathname}?${parameter}=${id}`, {
			shallow: true,
			replace: true,
		});
	}

	function pick(id: string): void {
		show(id);
		if (isStarted) {
			share(id);
		}
	}

	onMount(() => {
		view = rememberedBallotView(() => localStorage);
	});

	// The page is built with the opening scenario, whatever the address names, and the address can change without the visitor picking anything: by Back, or by the link on the logo.
	$effect(() => {
		const id = addressed;
		untrack(() => {
			const early = isStarted ? undefined : picked;
			isStarted = true;
			if (early !== undefined) {
				// A visitor who picked one before this ran keeps it.
				share(early);
			} else if (id !== scenario.id) {
				show(id);
			}
		});
	});

	function resultsId(ballotSet: BallotSet): string {
		return `results-${ballotSet.id}`;
	}

	async function countAll(options: AskOptions): Promise<Outcome> {
		const { ballotSets } = scenario;
		const answers = await Promise.all(
			ballotSets.map(async (ballotSet) => {
				return {
					ballotSet,
					answer: await countBallots(ballotSet, options),
				};
			}),
		);
		const shown = answers.find(({ answer }) => 'results' in answer);
		if (shown === undefined) {
			const [failure = 'broken'] = answers.flatMap(({ answer }) =>
				'failure' in answer ? [answer.failure] : [],
			);
			return { failure };
		}
		return {
			show: () => {
				for (const { ballotSet, answer } of answers) {
					counted.set(ballotSet.id, answer);
				}
			},
			shownAt: resultsId(shown.ballotSet),
		};
	}

	async function countOne(ballotSet: BallotSet, options: AskOptions): Promise<Outcome> {
		const answer = await countBallots(ballotSet, options);
		if ('failure' in answer) {
			return answer;
		}
		return {
			show: () => {
				counted.set(ballotSet.id, answer);
			},
			shownAt: resultsId(ballotSet),
		};
	}
</script>

<section class="pa-section">
	<div class="pa-wrap pa-columns">
		<div class="pa-stack">
			<Select
				label={labels.scenario}
				choices={[
					{ label: labels.madeUp, choices: inList(false) },
					{ label: labels.real, choices: inList(true) },
				]}
				bind:value={() => scenario.id, pick}
			/>
			<a class="pa-link pa-link-alone" href="#{myBallotsId}">{labels.useMyOwn}</a>
		</div>
		<div class="pa-stack">
			<h2 class="pa-heading">{scenario.name}</h2>
			<Paragraphs words={scenario.scene ?? page.scene} />
			{#key scenario.id}
				<CountButton label={labels.count} {ballots} count={countAll} />
			{/key}
		</div>
	</div>
</section>
{#each scenario.ballotSets as ballotSet, index (`${scenario.id}/${ballotSet.id}`)}
	{#snippet aboveResults()}
		<Paragraphs words={page.howToRead} />
		<FollowSelect {options} bind:followed />
	{/snippet}
	<BallotSetPart
		{ballotSet}
		dataset={scenario.dataset}
		resultsId={resultsId(ballotSet)}
		counted={counted.get(ballotSet.id)}
		countAgain={(asking: AskOptions) => countOne(ballotSet, asking)}
		{followed}
		{view}
		onView={index === 0
			? (chosen: BallotView) => {
					view = chosen;
					rememberBallotView(chosen, () => localStorage);
				}
			: undefined}
		{replaces}
		onCopy={() => {
			onCopy(ballotSet);
		}}
		children={ballotSet === firstCounted ? aboveResults : undefined}
	/>
{/each}
{#if isAnyCounted}
	<section class="pa-section">
		<div class="pa-wrap pa-columns">
			<h3 class="pa-heading">{labels.shows}</h3>
			<div class="pa-stack">
				<p class="pa-lede">{scenario.shows}</p>
				<p class="pa-text">{scenario.explanation}</p>
				<div>
					<h4 class="pa-list-heading">{labels.sources}</h4>
					<ul class="pa-others">
						{#each scenario.sources as { id, citation, url, at } (id)}
							<li>
								{#if url === undefined}
									{citation}
								{:else}
									<a class="pa-link" href={url}>{citation}</a>
								{/if}
								{at}
							</li>
						{/each}
					</ul>
				</div>
			</div>
		</div>
	</section>
{/if}
