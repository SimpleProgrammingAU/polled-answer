<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<script module lang="ts">
	import preview from '../../.storybook/preview.ts';
	import Notice from './Notice.svelte';

	const { Story } = preview.meta({
		title: 'Messages/Notice',
		component: Notice,
		parameters: { layout: 'padded' },
	});
</script>

<Story name="Example" asChild>
	<main class="pa-example">
		<Notice heading="Nothing you enter is kept">
			<p>Your ballots stay in this browser, and go to the server only to be counted.</p>
		</Notice>
		<Notice kind="warning" heading="This changes the ballots you’ve entered">
			<p>Removing an option takes it off every ballot that ranks it.</p>
		</Notice>
		<Notice kind="error" heading="The ballots weren’t counted">
			<p>The server didn’t answer. Your ballots are still here, so try again in a minute.</p>
		</Notice>
	</main>
</Story>

<Story name="Asking something" asChild>
	<Notice kind="warning" heading="This clears the ballots you’ve entered" takesFocus>
		<p>You’ve entered 3 ballot groups.</p>
		<div class="pa-actions">
			<button class="pa-button" type="button">Clear</button>
			<button class="pa-button pa-button-quiet" type="button">Keep</button>
		</div>
	</Notice>
</Story>
