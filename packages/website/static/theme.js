// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Puts the page in the colours that the visitor picked on an earlier one. The footer keeps the choice, in `rememberTheme` (packages/design-system/src/theme.ts), and src/theme.spec.ts holds the two together.
{
	let theme;
	try {
		theme = localStorage.getItem('theme');
	} catch {
		// The browser refuses the page its storage, so nothing was kept.
	}
	if (theme === 'light' || theme === 'dark') {
		document.documentElement.dataset.theme = theme;
	}
}
