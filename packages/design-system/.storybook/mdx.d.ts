// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What `@storybook/addon-docs` compiles an MDX page to: a React component, which only Storybook runs.
declare module '*.mdx' {
	const page: () => null;
	export default page;
}
