// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Times the count of one state's or territory's ballots in the Senate's golden dataset (docs/methods/datasets.md, "Australian Senate election, 2025"), for phase 3's performance target (CONTRIBUTING.md, "Performance targets"): reading its formal preferences and converting each ballot paper, then counting the ballots under au-stv-senate's spec version 1. It takes the path of the state's zip, as the golden tests keep it or as downloaded. It reaches only Node's built-in modules and the engine's own files, with the schemas package's types erased, so it runs from a copy of the engine's files, with no install.
//
//     node --max-old-space-size=4096 performance/senate.ts <aec-senate-formalpreferences-31496-NSW.zip>

// The AEC's file names.
// cspell:ignore formalpreferences

import { availableParallelism, cpus, freemem, totalmem } from 'node:os';
import path from 'node:path';

import { linesIn } from '../golden/lib/csv.ts';
import { readSenateBallots } from '../golden/lib/senate.ts';
import { zipEntry } from '../golden/lib/zip.ts';
import { count } from '../src/count.ts';
import { senateZip } from './lib/senate-zips.ts';

// Phase 3's target: the largest state counts in under 5 minutes.
const target = 5 * 60 * 1000;

function print(line: string): void {
	process.stdout.write(`${line}\n`);
}

function seconds(milliseconds: number): string {
	return `${(milliseconds / 1000).toFixed(1)} s`;
}

function gigabytes(bytes: number): string {
	return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

const [argument] = process.argv.slice(2);
if (argument === undefined) {
	throw new Error(
		"Give the path of a state's formal preferences zip, such as aec-senate-formalpreferences-31496-NSW.zip.",
	);
}
// pnpm runs the script in the engine's folder, and gives the folder it was started in as INIT_CWD,
// so a relative path is from there. The root's `performance:senate` starts pnpm again at the root,
// so through it, a relative path is from the root.
const zip = path.resolve(process.env.INIT_CWD ?? process.cwd(), argument);
const { state, seats, csv } = senateZip(path.basename(zip));

const [cpu] = cpus();
print(
	`Machine: ${cpu?.model.trim() ?? 'an unknown CPU'}, ${String(availableParallelism())} cores, ${gigabytes(totalmem())} memory (${gigabytes(freemem())} free), Node ${process.version} on ${process.platform} ${process.arch}`,
);
const limit = process.constrainedMemory();
if (limit > 0 && limit < totalmem()) {
	print(`Memory limit: ${gigabytes(limit)}`);
}

const started = performance.now();
const entry = await zipEntry(zip, csv);
const { layout, ballots } = await readSenateBallots(linesIn(entry));
const read = performance.now();
// Identical ballots share one array (readSenateBallots), so this counts the different ballots.
const different = new Set(ballots);
print(
	`Poll: ${state}, ${String(seats)} seats, ${String(layout.options.length)} options, ${String(ballots.length)} ballots (${String(different.size)} different)`,
);
print(`Read and convert: ${seconds(read - started)}`);

const counting = performance.now();
const { result } = count({
	rules: {
		method: 'au-stv-senate',
		specVersion: 1,
		parameters: { marked: { min: 1, max: 'all' }, seats },
	},
	options: layout.options,
	ballots,
	lotOrder: layout.options,
});
const counted = performance.now();
print(`Count: ${seconds(counted - counting)}`);
// The two parts, without the time spent finding the different ballots for the poll's line.
const total = read - started + (counted - counting);
print(`Total: ${seconds(total)}`);
print(`Under 5 minutes: ${total < target ? 'yes' : 'no'}`);
print(`Peak memory: ${gigabytes(process.resourceUsage().maxRSS * 1024)} resident`);
print(`Elected: ${result.elected.join(', ')}`);
