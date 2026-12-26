// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/**
A queue whose items each belong to someone, who take turns: each turn takes the item that has waited longest of whoever's turn it is, so nobody waits behind all of somebody else's. It has no limit of its own, but says what to give up so that a full one stays fair.
@typeParam Item - What waits, each item once.
@example
```ts
const queue = new FairQueue<string>();
queue.add('alice', 'a1');
queue.add('alice', 'a2');
queue.add('bob', 'b1');
const taken = [queue.take(), queue.take(), queue.take()]; // ['a1', 'b1', 'a2']
```
@since 0.2.0
*/
export class FairQueue<Item> {
	// Each owner's items, in the order they came, by owner, in the order of their turns. An owner with none isn't here.
	readonly #items = new Map<string, Set<Item>>();

	/**
	How many items wait, whoever they belong to.
	@returns The number of them.
	*/
	get size(): number {
		let size = 0;
		for (const items of this.#items.values()) {
			size += items.size;
		}
		return size;
	}

	/**
	Adds an item, behind its owner's others. An owner with no others takes a turn after everyone who's waiting.
	@param owner - Whose it is.
	@param item - What waits.
	*/
	add(owner: string, item: Item): void {
		const items = this.#items.get(owner) ?? new Set();
		items.add(item);
		this.#items.set(owner, items);
	}

	/**
	Takes an item out, wherever it is in the queue.
	@param owner - Whose it is.
	@param item - Which of theirs.
	@returns Whether it was waiting.
	*/
	delete(owner: string, item: Item): boolean {
		const items = this.#items.get(owner);
		const wasWaiting = items?.delete(item) === true;
		if (items?.size === 0) {
			this.#items.delete(owner);
		}
		return wasWaiting;
	}

	/**
	Takes the item whose turn it is, after which its owner's next turn comes after everyone else's who's waiting.
	@returns The item, or nothing when none waits.
	*/
	take(): Item | undefined {
		const [turn] = this.#items;
		if (turn === undefined) {
			return undefined;
		}
		const [owner, items] = turn;
		const [item] = items;
		this.#items.delete(owner);
		const rest = [...items].slice(1);
		if (rest.length > 0) {
			this.#items.set(owner, new Set(rest));
		}
		return item;
	}

	/**
	Takes out an item to make room for one of somebody else's, when that leaves the queue shared more evenly: the newest item of whoever has the most waiting.
	@param owner - Who wants to add an item.
	@returns The item taken out, or nothing when nobody has at least two more waiting than `owner` does, so that `owner` should wait for room instead.
	*/
	giveUpFor(owner: string): Item | undefined {
		let most: readonly [string, Set<Item>] | undefined;
		for (const entry of this.#items) {
			if (entry[1].size > (most?.[1].size ?? 0)) {
				most = entry;
			}
		}
		const waiting = this.#items.get(owner)?.size ?? 0;
		if (most === undefined || most[1].size < waiting + 2) {
			return undefined;
		}
		const [giving, items] = most;
		const kept = [...items];
		const newest = kept.pop();
		// They keep their turn, and have at least one item left.
		this.#items.set(giving, new Set(kept));
		return newest;
	}

	/**
	Empties the queue.
	@returns Every item that was waiting.
	*/
	clear(): Item[] {
		const cleared: Item[] = [];
		for (const items of this.#items.values()) {
			cleared.push(...items);
		}
		this.#items.clear();
		return cleared;
	}
}
