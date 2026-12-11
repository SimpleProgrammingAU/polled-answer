// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TraceEvent } from '@polledanswer/schemas/trace/1';

/** What a spec version's count works out, for `count` to declare as its result. */
export interface MethodCount {
	/** The count's events, in the order it takes its steps, up to its result. */
	readonly events: readonly TraceEvent[];
	/** The options elected, one for each seat filled, in the order the spec version gives them. */
	readonly elected: readonly OptionIdentifier[];
}
