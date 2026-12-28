// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What a build can be given, as Vite's `import.meta.env` holds it.

/** What a build was given. */
interface ImportMetaEnv {
	/** The address of another API to call, such as `http://localhost:3000`, for trying the website with one that runs on the same computer. */
	readonly VITE_API_ADDRESS?: string;
}
