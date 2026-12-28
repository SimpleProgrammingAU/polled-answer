<!-- Copyright 2026 Sam Janda
SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->

<!--
@component
A P with a ribbon that turns round its stem, and "AI" on a tag. It's temporary, and was made with AI.
-->
<script lang="ts">
	interface Props {
		/** Whether it's three times as big, for a page that's about the logo itself. */
		readonly isLarge?: boolean;
	}

	const { isLarge = false }: Props = $props();
</script>

<svg
	class={['pa-logo', isLarge && 'pa-logo-large']}
	viewBox="0 0 72 72"
	role="img"
	aria-label="Temporary AI logo"
>
	<path
		class="pa-logo-ribbon"
		d="M2.91 16.73Q15.86 4.5 40 4.5Q51.9 4.5 58.98 9.18Q67 14.49 67 24Q67 32.69 54.63 37.43Q48.62 39.74 33.52 42.72Q28.99 43.61 25.4 44.42L25.4 35.2Q28.31 34.57 31.78 33.89Q58 28.72 58 24Q58 13.5 40 13.5Q19.44 13.5 9.09 23.27Q8.44 23.89 7.6 24.2Q6.77 24.52 5.87 24.5Q4.98 24.47 4.16 24.11Q3.34 23.74 2.73 23.09Q2.11 22.44 1.8 21.6Q1.48 20.77 1.5 19.87Q1.53 18.98 1.89 18.16Q2.26 17.34 2.91 16.73ZM11.6 39.04L11.6 49.51Q11.61 51.79 15.61 52.59Q21.17 53.69 27.6 51.4L27.6 60.82Q20.46 62.72 13.86 61.41Q2.6 59.18 2.6 49.5L2.6 49.49Q2.61 42.86 11.6 39.04Z"
	/>
	<path
		d="M23 18.14L23 50.18Q19.34 50.88 16.08 50.23Q14.58 49.94 14 49.49L14 22.39Q17.9 19.71 23 18.14ZM23 64.14L23 70.5C23 71.33 22.33 72 21.5 72L15.5 72C14.67 72 14 71.33 14 70.5L14 63.88Q18.4 64.66 23 64.14ZM15.5 0L21.5 0C22.33 0 23 0.67 23 1.5L23 3.86Q18.2 4.96 14 6.74L14 1.5C14 0.67 14.67 0 15.5 0ZM34 46L68 46C70.21 46 72 47.79 72 50L72 68C72 70.21 70.21 72 68 72L34 72C31.79 72 30 70.21 30 68L30 50C30 47.79 31.79 46 34 46ZM37.92 67L42.38 67L43.27 64.27L49.18 64.27L50.09 67L54.55 67L48.46 51L43.98 51ZM55.6 67L64.08 67L64.08 64.03L61.88 64.03L61.88 53.97L64.08 53.97L64.08 51L55.6 51L55.6 53.97L57.8 53.97L57.8 64.03L55.6 64.03ZM44.34 60.99L46.21 55.34L48.1 60.99Z"
	/>
</svg>
