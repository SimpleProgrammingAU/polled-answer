// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// The API, for the checks of the pages that count ballots. It's the API's own code, run here, so a check sees what a visitor will and never asks the one in production.

import { buildApp } from '@polledanswer/api/src/app.ts';
import { noAddressLimits } from '@polledanswer/api/src/test-sandbox.ts';
import type { Page, Route } from 'playwright';
import { afterAll, beforeAll } from 'vitest';

import { apiAddress } from '../src/api-address.ts';
import { browserFor, untilRunning, website, type Opened, type OpenOptions } from './browser.ts';

const everyRequest = `${apiAddress()}/**`;

/** A page whose counts the API's own code makes. */
export interface OpenedWithApi extends Opened {
	/** The body of each request that the page sent the API, in order. */
	readonly sent: readonly string[];
}

/**
Starts a browser, a server of the website and the API for a spec, and stops them after it.
@returns Opens a page, by its path, and waits until it answers a visitor.
*/
export function websiteWithApi(): (url: string, options?: OpenOptions) => Promise<OpenedWithApi> {
	const openPage = browserFor(website);
	let app: Awaited<ReturnType<typeof buildApp>>;
	beforeAll(async () => {
		app = await buildApp({ logger: false }, { limits: noAddressLimits });
	});
	afterAll(async () => {
		await app.close();
	});
	return async (url, options = {}) => {
		const sent: string[] = [];
		const answer = async (route: Route): Promise<void> => {
			const request = route.request();
			const body = request.postData();
			sent.push(body ?? '');
			const { pathname } = new URL(request.url());
			const { statusCode, headers, rawPayload } = await app.inject({
				method: request.method() as 'POST',
				url: pathname,
				headers: await request.allHeaders(),
				...(body !== null && { payload: body }),
			});
			await route.fulfill({
				status: statusCode,
				headers: Object.fromEntries(
					Object.entries(headers).map(([name, value]) => [name, String(value)]),
				),
				body: rawPayload,
			});
		};
		const opened = await openPage(url, {
			...options,
			before: async (page) => {
				await page.context().route(everyRequest, answer);
				await options.before?.(page);
			},
		});
		if (options.context?.javaScriptEnabled !== false) {
			await untilRunning(opened.page);
		}
		return { ...opened, sent };
	};
}

/**
Has the API refuse a page's next requests, before it answers any others as it should.
@param page - The page.
@param refusals - What to do with each request, in order: the status to refuse it with, or `offline` to never answer.
*/
export async function refuseNext(
	page: Page,
	...refusals: readonly (number | 'offline')[]
): Promise<void> {
	const left = refusals.values();
	await page.route(everyRequest, async (route) => {
		const { value: refusal } = left.next();
		if (refusal === undefined) {
			await route.fallback();
		} else if (refusal === 'offline') {
			await route.abort('connectionrefused');
		} else {
			// As the API lets a page of any other site read its answers, and how long it asks for.
			const headers = {
				'access-control-allow-origin': '*',
				'access-control-expose-headers': 'Retry-After',
				'retry-after': '1',
			};
			await route.fulfill({ status: refusal, headers, json: { error: { code: 'other' } } });
		}
	});
}

/**
Holds the API's answers to a page back, so that a check can look at the page while it waits.
@param page - The page.
@param after - How many answers go through first.
@returns Lets the answers through.
*/
export async function holdAnswers(page: Page, after = 0): Promise<() => void> {
	const { promise, resolve } = Promise.withResolvers<undefined>();
	let asked = 0;
	await page.route(everyRequest, async (route) => {
		asked += 1;
		if (asked > after) {
			await promise;
		}
		await route.fallback();
	});
	return () => {
		resolve(undefined);
	};
}
