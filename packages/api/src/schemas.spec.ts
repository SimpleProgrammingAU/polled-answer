// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The schemas package's schemas keep to the API's schema rules (docs/api-conventions.md, ADR 0009), since the API serves traces from phase 4 and records from phase 5. Each is added to a bare Fastify that applies the rules with schema-rules.ts and names components as app.ts does, then used as a request body, whose rules are the strictest, and as a response.

import swagger from '@fastify/swagger';
import type { Trace } from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import Fastify, { type FastifyInstance } from 'fastify';
import { Type } from 'typebox';
import { describe, expect, it, vi } from 'vitest';

import { componentReference, schemaRuleOptions, schemaRules } from './schema-rules.ts';

// A trace that holds every kind of value trace schema v1 has: maps of whole numbers, some negative,
// Schulze's strengths with nothing among them, the fields only some voting methods use, a
// tie-break's order and the result. It's no count that any voting method makes.
const trace: Trace = {
	schema: 'https://polledanswer.com/schemas/trace/1',
	events: [
		{ type: 'QuotaComputed', quota: '11' },
		{ type: 'RoundStarted', round: 1 },
		{
			type: 'TotalsComputed',
			totals: { alice: '9007199254740993', bob: '-3' },
			exhaustedBallots: '1',
			exhaustedVotes: '2',
			votesLostToRounding: '1',
		},
		{
			type: 'HeadToHeadCountsComputed',
			headToHeadCounts: { alice: { bob: '2' }, bob: { alice: '1' } },
		},
		{
			type: 'StrengthsComputed',
			strengths: {
				alice: { bob: { winnerCount: '2', loserCount: '1' } },
				bob: { alice: null },
			},
		},
		{ type: 'DefeatKept', winner: 'alice', loser: 'bob', margin: '1' },
		{ type: 'DefeatSetAside', winner: 'bob', loser: 'alice', margin: '1' },
		{
			type: 'BallotsTransferred',
			from: 'alice',
			transferValue: '3/8',
			received: { bob: '5' },
			exhausted: '0',
		},
		{
			type: 'TieBroken',
			tieBreakPoint: 'equally-strong-defeats',
			round: 1,
			margin: '1',
			choosing: 2,
			order: [
				{ option: 'bob', settledBy: 'lotOrder' },
				{ option: 'alice', settledBy: 'rules' },
			],
		},
		{ type: 'OptionExcluded', option: 'bob' },
		{ type: 'OptionElected', option: 'alice' },
		{ type: 'ResultDeclared', result: { engineVersion: '0.1.0', elected: ['alice'] } },
	],
};

// A bare app with trace schema v1, whose `POST /traces` sends back the trace it's given.
async function echoing(): Promise<FastifyInstance> {
	const app = Fastify(schemaRuleOptions());
	await app.register(schemaRules);
	await app.register(swagger, {
		openapi: { openapi: '3.1.0', info: { title: 'Test', version: '0.0.0' } },
		refResolver: { buildLocalReference: componentReference },
	});
	app.addSchema(traceSchema);
	const schema = {
		summary: 'Send back a trace',
		description: 'Sends back the trace it is given.',
		body: Type.Ref(traceSchema.$id),
		response: { 200: Type.Ref(traceSchema.$id) },
	};
	app.post('/traces', { schema }, (request) => request.body);
	await app.ready();
	return app;
}

describe('trace schema v1', () => {
	it('keeps to the schema rules, as a request body and as a response', async () => {
		// `echoing` gets the app ready, which fails when a schema breaks a rule.
		await using app = await echoing();
		expect(app.hasRoute({ method: 'POST', url: '/traces' })).toBe(true);
	});

	it("writes a trace without a warning from the serialiser, which checks an event's type as it writes it", async () => {
		const warnings: unknown[] = [];
		const warn = vi.spyOn(console, 'warn').mockImplementation((...data: unknown[]) => {
			warnings.push(data);
		});
		try {
			await using app = await echoing();
			const response = await app.inject({ method: 'POST', url: '/traces', payload: trace });
			expect(response.statusCode).toBe(200);
			expect(warnings).toStrictEqual([]);
		} finally {
			warn.mockRestore();
		}
	});

	it('takes a trace in a request, and writes it back unchanged', async () => {
		await using app = await echoing();
		const response = await app.inject({ method: 'POST', url: '/traces', payload: trace });
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual(trace);
	});

	it('names its components after its $id, as trace.1 and trace.1-<$defs key>', async () => {
		await using app = await echoing();
		const { components } = app.swagger() as { components?: { schemas?: object } };
		const names = ['trace.1', ...Object.keys(traceSchema.$defs).map((key) => `trace.1-${key}`)];
		expect(new Set(Object.keys(components?.schemas ?? {}))).toEqual(new Set(names));
	});
});
