// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Builds HTML docs from the doc comments of every package with a `src` (`pnpm docs`), and checks them
// (`pnpm check:docs`). Each package's typedoc.json says which of its files to document.

import { existsSync } from 'node:fs';
import path from 'node:path';

import { workspacePackages } from './scripts/lib/workspace.ts';

const packages = path.join(import.meta.dirname, 'packages');
const mdn = 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects';

/** @type {Partial<import('typedoc').TypeDocOptions>} */
const config = {
	entryPointStrategy: 'packages',
	// A package without a `src` has nothing to document yet, as its `check` script also assumes.
	entryPoints: workspacePackages(import.meta.dirname)
		.filter((name) => existsSync(path.join(packages, name, 'src')))
		.map((name) => `packages/${name}`),
	out: 'dist/docs',
	// The root README links to packages that have no docs yet, which TypeDoc can't copy.
	readme: 'none',
	treatWarningsAsErrors: true,
	// Links resolve once the packages are merged, with these options.
	externalSymbolLinkMappings: {
		// So `@throws A {@link RangeError} when …` links built-in errors.
		typescript: { Error: `${mdn}/Error`, RangeError: `${mdn}/RangeError` },
	},
	// Packages take only these from the root, not the options above.
	packageOptions: {
		validation: { notExported: true, invalidLink: true, notDocumented: true },
	},
};

export default config;
