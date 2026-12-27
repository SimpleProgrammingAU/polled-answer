// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// The API's requests and answers, written from packages/api/openapi.json by `pnpm gen:api-types`. Change the API's schemas rather than this file.

/* eslint-disable unicorn/no-asterisk-prefix-in-documentation-comments, @typescript-eslint/consistent-indexed-object-style -- openapi-typescript writes its comments and its records this way. */

export interface paths {
	readonly '/v1/methods': {
		readonly parameters: {
			readonly query?: never;
			readonly header?: never;
			readonly path?: never;
			readonly cookie?: never;
		};
		/**
		 * List the voting methods
		 * @description The method catalogue: every voting method Polled Answer describes, with its method family, its ballot type, the voting criteria it passes and fails, and its spec versions, each with a `url` where a person can read about it. A spec version that the engine counts can be given to the sandbox, with the `parameters` it lists. A voting method with no spec version yet is listed too. In order of the voting methods' identifiers, by character code.
		 */
		readonly get: {
			readonly parameters: {
				readonly query?: {
					/** @description How many items to return. */
					readonly limit?: number;
					/** @description The previous page's `nextCursor`, to fetch the page after it. */
					readonly cursor?: string;
				};
				readonly header?: never;
				readonly path?: never;
				readonly cookie?: never;
			};
			readonly requestBody?: never;
			readonly responses: {
				/** @description One page of voting methods. */
				readonly 200: {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': {
							/** @description The page's items, in order. */
							readonly items: readonly {
								/** @description Its identifier, such as `schulze`, as a poll's rules name it in `method`. */
								readonly id: string;
								/** @description Its name, for a person to read. */
								readonly name: string;
								/** @description Its method family, whose counting idea it shares. */
								readonly family: {
									/** @description The method family's identifier. */
									readonly id: string;
									/** @description The method family's name, for a person to read. */
									readonly name: string;
									/** @description Where to read about the method family. */
									readonly url: string;
								};
								/** @description The ballot type it counts. */
								readonly ballotType: {
									/** @description The ballot type's identifier. */
									readonly id: string;
									/** @description The ballot type's name, for a person to read. */
									readonly name: string;
									/** @description Where to read about the ballot type. */
									readonly url: string;
								};
								/**
								 * @description Whether it fills one seat or several. Under a party-list method, one option can win several.
								 * @enum {unknown}
								 */
								readonly elects: 'one' | 'several';
								/** @description Whether it's proportional. Left out for a voting method that elects one. */
								readonly proportional?: {
									/** @description Whether every group of voters large enough to fill a share of the seats, who back the same options above the others, wins about that share. */
									readonly value: boolean;
									/** @description The works that say so. */
									readonly sources: readonly components['schemas']['Source'][];
								};
								/** @description The voting criteria it passes and fails. One that isn't here doesn't apply to it, or has no verdict yet. */
								readonly criteria: readonly {
									/** @description The voting criterion. */
									readonly criterion: {
										/** @description The voting criterion's identifier. */
										readonly id: string;
										/** @description The voting criterion's name, for a person to read. */
										readonly name: string;
										/** @description Where to read about the voting criterion. */
										readonly url: string;
									};
									/** @description Whether the voting method passes it, so `false` when it fails it. */
									readonly passes: boolean;
									/** @description The works that say so. */
									readonly sources: readonly components['schemas']['Source'][];
								}[];
								/** @description Its spec versions, the oldest first. Empty when it has none yet, so that nothing counts it. */
								readonly specVersions: readonly {
									/** @description Its number, from 1, as a poll's rules give it. */
									readonly specVersion: number;
									/** @description Whether the engine counts it, so that the sandbox takes it in a poll's rules. */
									readonly counted: boolean;
									/** @description Where to read it. */
									readonly url: string;
									/** @description The parameters a poll sets, each of which the `parameters` of its rules hold: its ballot type's that the spec version doesn't fix, then those the spec version adds. */
									readonly parameters: readonly {
										/** @description Its identifier: its member's name in the `parameters` of a poll's rules. */
										readonly id: string;
										/** @description Its name, for a person to read. */
										readonly name: string;
										/**
										 * @description What values it takes, which docs/methods/README.md, "The parameter format", gives for each kind. A kind may be added, so a client that doesn't know one can't offer the parameter's values.
										 * @example boolean
										 * @example count
										 * @example range
										 * @example labels
										 * @example size
										 */
										readonly kind: string;
									}[];
									/** @description The values it fixes some of its ballot type's parameters at, by the parameter's identifier, in the form a poll's value takes. A poll's rules don't hold these. Left out when it fixes none. */
									readonly fixedParameters?: {
										readonly [key: string]: unknown;
									};
								}[];
							}[];
							/** @description Pass as `?cursor=` for the next page. `null` on the last page. */
							readonly nextCursor: string | null;
						};
					};
				};
				/** @description The request was rejected. On a 429, `Retry-After` says in how many seconds to try again. */
				readonly '4XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
				/** @description Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again. */
				readonly '5XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
			};
		};
		readonly put?: never;
		readonly post?: never;
		readonly delete?: never;
		readonly options?: never;
		readonly head?: never;
		readonly patch?: never;
		readonly trace?: never;
	};
	readonly '/v1/scenarios': {
		readonly parameters: {
			readonly query?: never;
			readonly header?: never;
			readonly path?: never;
			readonly cookie?: never;
		};
		/**
		 * List the scenarios
		 * @description The scenarios: ballots chosen to show a phenomenon of voting methods, such as the spoiler effect, or taken from a real election. Each is listed with what it shows and its sources, but without its ballots, which `GET /v1/scenarios/{scenarioId}` gives. In order of the scenarios' identifiers, by character code.
		 */
		readonly get: {
			readonly parameters: {
				readonly query?: {
					/** @description How many items to return. */
					readonly limit?: number;
					/** @description The previous page's `nextCursor`, to fetch the page after it. */
					readonly cursor?: string;
				};
				readonly header?: never;
				readonly path?: never;
				readonly cookie?: never;
			};
			readonly requestBody?: never;
			readonly responses: {
				/** @description One page of scenarios. */
				readonly 200: {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': {
							/** @description The page's items, in order. */
							readonly items: readonly {
								/** @description Its identifier, such as `spoiler-effect`, which never changes, so a page can link to it. */
								readonly id: string;
								/** @description Its name, for a person to read. */
								readonly name: string;
								/** @description Who's voting and on what, in a sentence or two, to read before the ballots are counted, since it gives nothing away of what the scenario shows. Left out when it hasn't been written yet. */
								readonly scene?: string;
								/** @description What it shows, in a sentence. */
								readonly shows: string;
								/** @description How its ballots show it, in a paragraph of plain text. */
								readonly explanation: string;
								/** @description The works that describe what it shows, or that its ballots come from. */
								readonly sources: readonly components['schemas']['Source'][];
								readonly dataset?: components['schemas']['Dataset'];
							}[];
							/** @description Pass as `?cursor=` for the next page. `null` on the last page. */
							readonly nextCursor: string | null;
						};
					};
				};
				/** @description The request was rejected. On a 429, `Retry-After` says in how many seconds to try again. */
				readonly '4XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
				/** @description Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again. */
				readonly '5XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
			};
		};
		readonly put?: never;
		readonly post?: never;
		readonly delete?: never;
		readonly options?: never;
		readonly head?: never;
		readonly patch?: never;
		readonly trace?: never;
	};
	readonly '/v1/scenarios/{scenarioId}': {
		readonly parameters: {
			readonly query?: never;
			readonly header?: never;
			readonly path?: never;
			readonly cookie?: never;
		};
		/**
		 * Get a scenario
		 * @description One scenario in full, with its ballot sets. Each has a `comparison`, ready to send to `POST /v1/compare` as it is, and says what each voting method elects. An identifier that isn't a scenario's is a `not_found`.
		 */
		readonly get: {
			readonly parameters: {
				readonly query?: never;
				readonly header?: never;
				readonly path: {
					/** @description The scenario's identifier, as the list gives it, such as `spoiler-effect`. */
					readonly scenarioId: string;
				};
				readonly cookie?: never;
			};
			readonly requestBody?: never;
			readonly responses: {
				/** @description A scenario, in full. */
				readonly 200: {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': {
							/** @description Its identifier, such as `spoiler-effect`, which never changes, so a page can link to it. */
							readonly id: string;
							/** @description Its name, for a person to read. */
							readonly name: string;
							/** @description Who's voting and on what, in a sentence or two, to read before the ballots are counted, since it gives nothing away of what the scenario shows. Left out when it hasn't been written yet. */
							readonly scene?: string;
							/** @description What it shows, in a sentence. */
							readonly shows: string;
							/** @description How its ballots show it, in a paragraph of plain text. */
							readonly explanation: string;
							/** @description The works that describe what it shows, or that its ballots come from. */
							readonly sources: readonly components['schemas']['Source'][];
							readonly dataset?: components['schemas']['Dataset'];
							/** @description Its ballot sets. It has several when what it shows is the difference between them, such as one with an option and one without it. */
							readonly ballotSets: readonly {
								/** @description Its identifier, which no other of the scenario's ballot sets has. */
								readonly id: string;
								/** @description What its ballots are, and how they differ from the scenario's other ballot sets. */
								readonly description: string;
								/** @description The body to send to `POST /v1/compare`, as it is, to count the ballots under every one of the rules. With one of them as its `rules`, in place of the list, it goes to `POST /v1/tally`, which gives the trace that explains the result, and, without the `lotOrder` too, to `POST /v1/chances`, which says how much the result depended on it. */
								readonly comparison: {
									/** @description The rules to count under. */
									readonly rules: readonly {
										/** @description The voting method's identifier. */
										readonly method: string;
										/** @description The spec version to count under. */
										readonly specVersion: number;
										/** @description The poll's parameters, by their identifiers. */
										readonly parameters: {
											readonly [key: string]: unknown;
										};
									}[];
									/** @description The options to elect from. */
									readonly options: readonly string[];
									/** @description The ballots, one by one, each as the sandbox takes it. */
									readonly ballots: readonly unknown[];
									/** @description The lot order that breaks the ties the rules leave. */
									readonly lotOrder: readonly string[];
								};
								/** @description What each voting method elects, in the order of the comparison's rules, which is the order `POST /v1/compare` answers in. */
								readonly counts: readonly {
									/** @description The voting method's identifier. */
									readonly method: string;
									/** @description The spec version counted under. */
									readonly specVersion: number;
									/** @description The options it elects, in the order its result gives them. */
									readonly elected: readonly string[];
								}[];
							}[];
						};
					};
				};
				/** @description The request was rejected. On a 429, `Retry-After` says in how many seconds to try again. */
				readonly '4XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
				/** @description Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again. */
				readonly '5XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
			};
		};
		readonly put?: never;
		readonly post?: never;
		readonly delete?: never;
		readonly options?: never;
		readonly head?: never;
		readonly patch?: never;
		readonly trace?: never;
	};
	readonly '/v1/tally': {
		readonly parameters: {
			readonly query?: never;
			readonly header?: never;
			readonly path?: never;
			readonly cookie?: never;
		};
		readonly get?: never;
		readonly put?: never;
		/**
		 * Count ballots in the sandbox
		 * @description Counts the ballots under the rules given, as if they were a poll's, and answers with the result and the trace that explains it, in trace schema v1. Nothing is stored. The same request, with the same lot order, always gets the same answer. A request that can't be counted, such as one with an invalid ballot or a parameter its spec version doesn't take, is an `invalid_request` whose `details` say where: for an invalid ballot, each rule it breaks, and for anything else, the first mistake found. A ballot whose shape the schema refuses, such as a number, is reported before the engine checks the ballots in order. The body is at most 512 KB, and the schema gives the most of everything in it.
		 */
		readonly post: {
			readonly parameters: {
				readonly query?: never;
				readonly header?: never;
				readonly path?: never;
				readonly cookie?: never;
			};
			readonly requestBody: {
				readonly content: {
					readonly 'application/json': {
						readonly rules: components['schemas']['Rules'];
						/** @description The options, each named by its identifier, a string that isn't empty, once, in the order a trace lists totals in. */
						readonly options: readonly string[];
						/** @description The ballots, each valid under the rules, in any order. None at all is counted too, and the lot order decides. */
						readonly ballots: readonly components['schemas']['Ballot'][];
						/** @description Every option, once, in the order that breaks the ties the rules leave, as tie-break framework version 1 says. Left out, one is drawn at random, and the answer gives it. */
						readonly lotOrder?: readonly string[];
					};
				};
			};
			readonly responses: {
				/** @description The count: its result, the trace that explains it, and its lot order. */
				readonly 200: {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': {
							readonly result: components['schemas']['trace.1-Result'];
							readonly trace: components['schemas']['trace.1'];
							/** @description The lot order the count broke its ties with: the one the request gave, or the one drawn for it. */
							readonly lotOrder: readonly string[];
						};
					};
				};
				/** @description The request was rejected. On a 429, `Retry-After` says in how many seconds to try again. */
				readonly '4XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
				/** @description Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again. */
				readonly '5XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
			};
		};
		readonly delete?: never;
		readonly options?: never;
		readonly head?: never;
		readonly patch?: never;
		readonly trace?: never;
	};
	readonly '/v1/compare': {
		readonly parameters: {
			readonly query?: never;
			readonly header?: never;
			readonly path?: never;
			readonly cookie?: never;
		};
		readonly get?: never;
		readonly put?: never;
		/**
		 * Compare voting methods in the sandbox
		 * @description Counts the same ballots under each of the rules given, as if they were a poll's, and answers with each result, side by side. Nothing is stored. Every count uses the same lot order, so a difference between two results comes from their rules, never from chance, and each says whether the lot order broke a tie in it. Each result is the one `POST /v1/tally` gives for the same rules, ballots and lot order, which also gives the trace that explains it. Every voting method must count the same ballot type, such as ranked ballots. To set Plurality beside voting methods that count ranked ballots, send the option each ballot ranks first to `POST /v1/tally`, with the same lot order: the API never converts ballots, since voters who mark one option might not mark the one they rank first. When a ballot is invalid under some of the rules, such as one that ranks options equally under `instant-runoff`, those counts have an `error` in place of a `result`, and the rest are still answered: the status is 200 even when every count has an error. Any other mistake is an `invalid_request` for the whole request, such as a parameter that a spec version doesn't take, or a ballot in the shape of no ballot type, such as a number. The body is at most 512 KB, and the schema gives the most of everything in it.
		 */
		readonly post: {
			readonly parameters: {
				readonly query?: never;
				readonly header?: never;
				readonly path?: never;
				readonly cookie?: never;
			};
			readonly requestBody: {
				readonly content: {
					readonly 'application/json': {
						/** @description The rules to count under, one count for each, in the order the answer gives them. Every voting method must count the same ballot type. One may appear more than once, such as with other parameters. */
						readonly rules: readonly components['schemas']['Rules'][];
						/** @description The options, each named by its identifier, a string that isn't empty, once, in the order a trace lists totals in. */
						readonly options: readonly string[];
						/** @description The ballots, in any order, which every count counts. Rules under which one is invalid get an error in place of a result. None at all is counted too, and the lot order decides. */
						readonly ballots: readonly components['schemas']['Ballot'][];
						/** @description Every option, once, in the order that breaks the ties the rules leave, as tie-break framework version 1 says. Left out, one is drawn at random, and the answer gives it. */
						readonly lotOrder?: readonly string[];
					};
				};
			};
			readonly responses: {
				/** @description The counts, side by side, and the lot order they share. */
				readonly 200: {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': {
							/** @description Each count, in the order the request gives the rules, with its `result` or, when a ballot is invalid under its rules, an `error`. */
							readonly counts: readonly (
								| {
										/** @description The voting method's identifier, as its rules in the request give it. */
										readonly method: string;
										/** @description The spec version counted under, as its rules in the request give it. */
										readonly specVersion: number;
										readonly result: components['schemas']['trace.1-Result'];
										/** @description Whether the lot order broke a tie that the rules left, wherever in the count that was. When it's `false`, the count gives the same result under any lot order. When it's `true`, the result may or may not have depended on it: `POST /v1/chances` says how much. */
										readonly lotOrderBrokeTie: boolean;
								  }
								| {
										/** @description The voting method's identifier, as its rules in the request give it. */
										readonly method: string;
										/** @description The spec version counted under, as its rules in the request give it. */
										readonly specVersion: number;
										readonly error: components['schemas']['ErrorBody']['error'];
								  }
							)[];
							/** @description The lot order every count broke its ties with: the one the request gave, or the one drawn for it. `POST /v1/tally`, given it and the rules of one count, gives the trace that explains its result. */
							readonly lotOrder: readonly string[];
						};
					};
				};
				/** @description The request was rejected. On a 429, `Retry-After` says in how many seconds to try again. */
				readonly '4XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
				/** @description Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again. */
				readonly '5XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
			};
		};
		readonly delete?: never;
		readonly options?: never;
		readonly head?: never;
		readonly patch?: never;
		readonly trace?: never;
	};
	readonly '/v1/chances': {
		readonly parameters: {
			readonly query?: never;
			readonly header?: never;
			readonly path?: never;
			readonly cookie?: never;
		};
		readonly get?: never;
		readonly put?: never;
		/**
		 * Show how much a result depended on the lot order
		 * @description Gives each option's chance: the share of all possible lot orders under which a count of the ballots, under the rules given, elects it. A lot order breaks the ties that the rules leave, so where one decided which option was elected, another could have elected another. Nothing is stored. The chances are exact wherever that takes few enough counts, and an exact chance of `1/1` means that every lot order elects the option. Where it would take too many, such as when many options tie to be excluded, they come from a sample of 1000 lot orders, or 100 for a poll of more than 20 options or 1000 ballots, and `exact` is false. A chance of `1/1` then means only that none of those went another way. The sample is always the same for the same options, so the same request always gets the same answer. It takes no `lotOrder`: `POST /v1/tally` counts under one. A request that can't be counted is refused as `POST /v1/tally` refuses it. The body is at most 512 KB, and the schema gives the most of everything in it.
		 */
		readonly post: {
			readonly parameters: {
				readonly query?: never;
				readonly header?: never;
				readonly path?: never;
				readonly cookie?: never;
			};
			readonly requestBody: {
				readonly content: {
					readonly 'application/json': {
						readonly rules: components['schemas']['Rules'];
						/** @description The options, each named by its identifier, a string that isn't empty, once, in the order a trace lists totals in. */
						readonly options: readonly string[];
						/** @description The ballots, each valid under the rules, in any order. With none at all, every option ties, and the lot order alone decides. */
						readonly ballots: readonly components['schemas']['Ballot'][];
					};
				};
			};
			readonly responses: {
				/** @description Each option's chance. It says how much the result depended on the lot order, and nothing about how the voters might have voted, so it isn't a margin of error. */
				readonly 200: {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': {
							/** @description The version of the tally engine that counted the ballots. */
							readonly engineVersion: string;
							/** @description Every option's chance, by its identifier: the share of lot orders under which it's elected, to any seat, as a fraction in lowest terms, such as `1/3`. It's `1/1` for an option that every lot order elects, and `0/1` for one that none does. So they add up to how many options a count elects. When `exact` is false, they're shares of the lot orders tried, so `1/1` means only that none of those went another way. */
							readonly chances: {
								readonly [key: string]: string;
							};
							/** @description Whether the chances are over every possible lot order. When false, they are over a sample of them, and `lotOrders` says how many. */
							readonly exact: boolean;
							/** @description How many lot orders were tried, when that was only a sample of them. Left out when the chances are exact. */
							readonly lotOrders?: number;
						};
					};
				};
				/** @description The request was rejected. On a 429, `Retry-After` says in how many seconds to try again. */
				readonly '4XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
				/** @description Something went wrong in the API. On a 503, it was too busy to count, had to stop counting, or is stopping itself, and `Retry-After` says in how many seconds to try again. */
				readonly '5XX': {
					headers: {
						readonly [name: string]: unknown;
					};
					content: {
						readonly 'application/json': components['schemas']['ErrorBody'];
					};
				};
			};
		};
		readonly delete?: never;
		readonly options?: never;
		readonly head?: never;
		readonly patch?: never;
		readonly trace?: never;
	};
}
export type webhooks = Record<string, never>;
export interface components {
	schemas: {
		/** @description The body of every error response. */
		readonly ErrorBody: {
			/** @description What went wrong. */
			readonly error: {
				/**
				 * @description Stable and machine-readable, in snake_case. Clients branch on this, never on `message`, and treat a code they don't know by its HTTP status or, inside a 200, as a failure of the one thing it's given for.
				 * @example invalid_request
				 * @example unauthenticated
				 * @example forbidden
				 * @example not_found
				 * @example conflict
				 * @example idempotency_key_reused
				 * @example rate_limited
				 * @example internal
				 * @example unavailable
				 */
				readonly code: string;
				/** @description For a person to read. Free to change. */
				readonly message: string;
				/** @description Where the request is wrong. Only on `invalid_request`: the first place it fails its schema, or each mistake a route finds in it, such as every rule a ballot breaks, up to 20. */
				readonly details?: readonly {
					/** @description A JSON Pointer into the request, starting with the part that failed: `body`, `querystring`, `params` or `headers`. */
					readonly path: string;
					/** @description What was wrong there, for a person to read. */
					readonly message: string;
				}[];
			};
		};
		/** @description A work that supports a claim, and where in it. */
		readonly Source: {
			/** @description The work's identifier, such as `schulze-2011`. */
			readonly id: string;
			/** @description The work, as a reference list in APA 7 style gives it, in plain text. */
			readonly citation: string;
			/** @description Where to read it. Left out when nowhere is known. */
			readonly url?: string;
			/** @description Where in the work the claim is made, such as `p. 52`, `Section 4.2` or `Table 3`. Left out when no one place makes it. */
			readonly at?: string;
		};
		/** @description Where the ballots come from, and on what terms, when they're a real election's. Left out when they were written for the scenario. */
		readonly Dataset: {
			/** @description The golden dataset's identifier, from docs/methods/datasets.md. */
			readonly goldenDataset: string;
			/** @description Where the original ballots are. */
			readonly url: string;
			/** @description Who to credit for them. */
			readonly credit: string;
			/** @description The terms the ballots are under. */
			readonly licence: {
				/** @description The licence's name. */
				readonly name: string;
				/** @description Where to read it. */
				readonly url: string;
				/** @description The notice it asks every copy to carry, so show it wherever the ballots are. Left out when it asks for none. */
				readonly notice?: string;
			};
			/** @description How the ballots here differ from the original, who changed them, and when. */
			readonly changes: string;
		};
		/** @description The rules to count under: the voting method, its spec version and its parameters. */
		readonly Rules: {
			/**
			 * @description The voting method's identifier, such as `instant-runoff`: one the engine counts.
			 * @enum {unknown}
			 */
			readonly method:
				| 'plurality'
				| 'approval'
				| 'score'
				| 'instant-runoff'
				| 'borda'
				| 'schulze'
				| 'ranked-pairs'
				| 'copeland'
				| 'au-stv-senate';
			/** @description The spec version of the voting method to count under: one the engine counts, which may be any of them. */
			readonly specVersion: number;
			/** @description The poll's parameters (docs/methods/README.md, "The parameter format"): each of its ballot type's that its spec version doesn't fix, and each its spec version adds, and no others. */
			readonly parameters: {
				/** @description How many options a ballot marks, as `min` and `max`, each a safe integer of at least 1 or `"all"`. Every ballot type but single choice takes it. */
				readonly marked?: {
					/** @description A safe integer of at least 1, or `"all"`, the number of options. */
					readonly min: number | 'all';
					/** @description A safe integer of at least 1, or `"all"`, the number of options. */
					readonly max: number | 'all';
				};
				/** @description Whether a ranked ballot may rank options equally, in a group, unless its spec version fixes it. */
				readonly equalRankings?: boolean;
				/** @description A scored ballot's lowest score, `min`, and its highest, `max`: two safe integers, with `min` less than `max`. */
				readonly scale?: {
					/** @description A safe integer. */
					readonly min: number;
					/** @description A safe integer. */
					readonly max: number;
				};
				/** @description How many seats the poll fills, under a voting method that elects several, such as `au-stv-senate`. */
				readonly seats?: number;
			};
		};
		/** @description A ballot, in its voting method's ballot type (docs/methods/ballot-types/1.md): for single choice, an option's identifier; for multi-choice, an array of them; for ranked, an array of them, most preferred first, in which a group of options ranked equally is an array of two or more; and for scored, an object of scores, by option. The schema checks only this much, and the engine the rest. */
		readonly Ballot:
			| string
			| readonly (string | readonly string[])[]
			| {
					readonly [key: string]: number | string;
			  };
		/** @description A trace: the step-by-step account of how a count reached its result. Every number that the count works out from the ballots, such as a total, is a decimal string, with no leading zeros and no `+`, a `-` before a negative number, and `0` for zero. A fraction, such as a transfer value, is one string: its numerator and denominator in lowest terms, each written that way and joined by `/`, as in `3/8`, with any `-` on the numerator. Only a round's number, `round`, and how many options a tie-break was choosing, `choosing`, are JSON integers. Options are named by their identifiers, which the poll gives them. A field that isn't required is left out where a voting method has no use for it, and is always there where it has one, even at `0`. The trace doesn't hold the poll's rules, options, ballots or lot order, which a verifier also needs to repeat the count. This schema's patterns are ECMA-262 regular expressions, as JSON Schema says, so `$` matches only at the end of a string, never before a line break at its end. */
		readonly 'trace.1': {
			/**
			 * @description The `$id` of the trace's schema, which names its format and its version.
			 * @enum {string}
			 */
			readonly schema: 'https://polledanswer.com/schemas/trace/1';
			/** @description The count's events, in the order it takes its steps, as each event's description says. The last is the count's only `ResultDeclared`. The schema checks only that there's one: a verifier checks that it's the only one, and the last. */
			readonly events: readonly components['schemas']['trace.1-Event'][];
		};
		/** @description One step of a count, named by its `type`. */
		readonly 'trace.1-Event':
			| components['schemas']['trace.1-RoundStarted']
			| components['schemas']['trace.1-QuotaComputed']
			| components['schemas']['trace.1-TotalsComputed']
			| components['schemas']['trace.1-HeadToHeadCountsComputed']
			| components['schemas']['trace.1-StrengthsComputed']
			| components['schemas']['trace.1-DefeatKept']
			| components['schemas']['trace.1-DefeatSetAside']
			| components['schemas']['trace.1-BallotsTransferred']
			| components['schemas']['trace.1-OptionElected']
			| components['schemas']['trace.1-OptionExcluded']
			| components['schemas']['trace.1-TieBroken']
			| components['schemas']['trace.1-ResultDeclared'];
		/** @description A round starts, in a count that goes in rounds, such as instant-runoff or Australian Senate STV. The round's events follow it, up to the next `RoundStarted` or the `ResultDeclared`. */
		readonly 'trace.1-RoundStarted': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'RoundStarted';
			/** @description The round's number: 1 for the first round, and one more than the previous round's after that. */
			readonly round: number;
		};
		/** @description The quota, the number of votes that elects an option, in an STV count with a quota. It's the count's first event, before round 1 starts. */
		readonly 'trace.1-QuotaComputed': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'QuotaComputed';
			/** @description The quota, as a decimal string. It's at least 1. */
			readonly quota: string;
		};
		/** @description Each option's total. Under Plurality, Approval, Score and Borda, it's the count's first event, and under Copeland it follows `HeadToHeadCountsComputed`. In a count that goes in rounds, each round has one, after its `RoundStarted` and any `BallotsTransferred`, giving the totals at the end of the round. */
		readonly 'trace.1-TotalsComputed': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'TotalsComputed';
			/** @description Each option's total, by its identifier, as a decimal string, which can be negative under Score, Borda and Copeland. Under a voting method that doesn't count in rounds, it holds every option. Under instant-runoff, it holds the continuing options. Under Australian Senate STV, it holds the votes of each continuing or elected option, and of each excluded option that still has ballots to transfer at the end of the round. An option excluded with no ballots is in no later `TotalsComputed`. */
			readonly totals: {
				readonly [key: string]: string;
			};
			/** @description Under instant-runoff: how many of the poll's ballots are exhausted by the end of the round, as a decimal string. */
			readonly exhaustedBallots?: string;
			/** @description Under Australian Senate STV: the exhausted votes by the end of the round, as a decimal string. */
			readonly exhaustedVotes?: string;
			/** @description Under Australian Senate STV: the votes lost to rounding in all the rounds so far, as a decimal string. One round can bring them down, but never below 0. */
			readonly votesLostToRounding?: string;
		};
		/** @description Each option's head-to-head count over each other option. Under Schulze, Ranked Pairs and Copeland, it's the count's first event. */
		readonly 'trace.1-HeadToHeadCountsComputed': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'HeadToHeadCountsComputed';
			/** @description Each option's head-to-head counts, by its identifier: for each other option, by that option's identifier, how many ballots rank the first option above the second, as a decimal string. Every ordered pair of two different options is there. */
			readonly headToHeadCounts: {
				readonly [key: string]: {
					readonly [key: string]: string;
				};
			};
		};
		/** @description Under Schulze, each option's strength over each other option. It follows `HeadToHeadCountsComputed`. */
		readonly 'trace.1-StrengthsComputed': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'StrengthsComputed';
			/** @description Each option's strengths, by its identifier: for each other option, by that option's identifier, the first option's strength over the second, or `null` when the first has no path of defeats to the second, so that its strength over it is nothing. Every ordered pair of two different options is there. */
			readonly strengths: {
				readonly [key: string]: {
					readonly [key: string]: components['schemas']['trace.1-Strength'] | null;
				};
			};
		};
		/** @description One option's strength over another under Schulze: that of its strongest path of defeats to the other, which is that of the path's weakest defeat, given as the defeat's two head-to-head counts, as in 6–3. */
		readonly 'trace.1-Strength': {
			/** @description The weakest defeat's winner's head-to-head count over its loser, as a decimal string. It's at least 1. */
			readonly winnerCount: string;
			/** @description The weakest defeat's loser's head-to-head count over its winner, as a decimal string. */
			readonly loserCount: string;
		};
		/** @description Under Ranked Pairs, a defeat that the count keeps. After `HeadToHeadCountsComputed`, the count writes a `DefeatKept` or a `DefeatSetAside` for each defeat, in the order it takes them, from the largest margin to the smallest. Of the defeats with one margin, those that close a cycle with the kept defeats of larger margins come first, all set aside, then the rest. When the tie-break point for equally strong defeats orders the rest, its `TieBroken` comes before them, and they're in the order it gives them, whether each is kept or set aside. Wherever the spec version leaves the order open, defeats go by their winners' identifiers, then their losers', each compared by its UTF-8 bytes, byte by byte, with an identifier that's the start of a longer one first. */
		readonly 'trace.1-DefeatKept': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'DefeatKept';
			/** @description The identifier of the option that wins the defeat. */
			readonly winner: string;
			/** @description The identifier of the option that the defeat beats. */
			readonly loser: string;
			/** @description The defeat's margin, as a decimal string. It's at least 1. */
			readonly margin: string;
		};
		/** @description Under Ranked Pairs, a defeat that the count sets aside, because it would close a cycle with the defeats kept before it. It takes its place among the defeats as `DefeatKept`'s description says. */
		readonly 'trace.1-DefeatSetAside': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'DefeatSetAside';
			/** @description The identifier of the option that wins the defeat. */
			readonly winner: string;
			/** @description The identifier of the option that the defeat beats. */
			readonly loser: string;
			/** @description The defeat's margin, as a decimal string. It's at least 1. */
			readonly margin: string;
		};
		/** @description A transfer: ballots that move from one option to the continuing options they rank next, or that are exhausted because they rank none. It follows its round's `RoundStarted`, before the round's `TotalsComputed`. Under instant-runoff, a round from round 2 has one when the option that the round before it excluded had ballots, and transfers them. Under Australian Senate STV, each round from round 2 is one transfer: an elected option's surplus, or one parcel of an excluded option's ballots. */
		readonly 'trace.1-BallotsTransferred': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'BallotsTransferred';
			/** @description The identifier of the option whose ballots are transferred: an elected option, whose surplus they carry, or an excluded one. */
			readonly from: string;
			/** @description Under Australian Senate STV: the transfer value the ballots are transferred at, as a fraction, such as `3/8`, or `1/1` for a whole vote. It's more than 0 and no more than 1. */
			readonly transferValue?: string;
			/** @description How many of the ballots each continuing option receives, by its identifier, as a decimal string. Every continuing option is there, with `0` when it receives none. */
			readonly received: {
				readonly [key: string]: string;
			};
			/** @description How many of the ballots rank no continuing option, and so are exhausted, as a decimal string. */
			readonly exhausted: string;
		};
		/** @description An option elected to a seat. Under a voting method that fills one seat without rounds, it's the event before `ResultDeclared`. Under instant-runoff, it ends the round that elects it. Under Australian Senate STV, the options that reach the quota in a round are elected after its `TotalsComputed` and before any `OptionExcluded` in the round, and those elected to the last seats without the quota come after any `OptionExcluded` in the round. Options elected together are in their order of election. An option that fills several seats is elected once for each. */
		readonly 'trace.1-OptionElected': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'OptionElected';
			/** @description The identifier of the option elected. */
			readonly option: string;
		};
		/** @description An option excluded from the count, which instant-runoff's spec version calls eliminating it. Under instant-runoff, it ends the round that excludes it. Under Australian Senate STV, it comes after its round's `TotalsComputed` and the `OptionElected` of each option that reached the quota in that round. An option with no ballots takes no round to exclude, so another `OptionExcluded`, or the `OptionElected` events that end the count, can follow its exclusion in the same round. */
		readonly 'trace.1-OptionExcluded': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'OptionExcluded';
			/** @description The identifier of the option excluded. */
			readonly option: string;
		};
		/** @description A tie broken at one of the spec version's tie-break points, with enough for a verifier to repeat the tie-break. It comes just before the events it decides: the `OptionElected` or `OptionExcluded` of the option it chooses, the `OptionElected` events of the options it puts in their order of election, or the `DefeatKept` and `DefeatSetAside` events of the equally strong defeats it orders. */
		readonly 'trace.1-TieBroken': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'TieBroken';
			/** @description The tie-break point's identifier, as its spec version declares it, such as `tie-for-first`. */
			readonly tieBreakPoint: string;
			/** @description Under instant-runoff and Australian Senate STV: where the tie happened, the round whose totals are tied. */
			readonly round?: number;
			/** @description Under Ranked Pairs' tie-break point for equally strong defeats: where the tie happened, the defeats' margin, as a decimal string. It's at least 1. */
			readonly margin?: string;
			/** @description How many of the tied options the count was choosing, such as 1 when it was choosing one to elect or to exclude. It's the number of tied options when the count was choosing an order of all of them. */
			readonly choosing: number;
			/** @description The tied options, each once, in the order the tie-break put them in, best first, so that one it chose to exclude is last. Each has what settled its place. */
			readonly order: readonly components['schemas']['trace.1-TieBreakPlace'][];
		};
		/** @description One place in the order a tie-break put the tied options in. */
		readonly 'trace.1-TieBreakPlace': {
			/** @description The identifier of the option in this place. */
			readonly option: string;
			/**
			 * @description What settled the place: `rules`, the rules the spec version gives the tie-break point, or `lotOrder`, the poll's lot order, which breaks whatever those rules leave.
			 * @enum {string}
			 */
			readonly settledBy: 'rules' | 'lotOrder';
		};
		/** @description The count's result. It's the trace's last event, and its only `ResultDeclared`. */
		readonly 'trace.1-ResultDeclared': {
			/**
			 * @description The event's name.
			 * @enum {string}
			 */
			readonly type: 'ResultDeclared';
			readonly result: components['schemas']['trace.1-Result'];
		};
		/** @description What a count gives: the options it elects to its seats, and the engine version that counted it. */
		readonly 'trace.1-Result': {
			/** @description The version of the tally engine that counted the result, as semver 2.0.0 writes one, such as `1.2.0` or `1.3.0-rc.1`. */
			readonly engineVersion: string;
			/** @description The identifiers of the options elected, one for each seat filled, in the order the spec version gives them. An option that fills several seats is in it once for each. */
			readonly elected: readonly string[];
		};
	};
	responses: never;
	parameters: never;
	requestBodies: never;
	headers: never;
	pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
