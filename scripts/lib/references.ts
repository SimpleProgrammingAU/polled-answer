// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Person, Reference, ReferencesFile } from '../../packages/api/src/method-files.ts';
import { fieldsIn, itemsIn } from './json.ts';
import { headingsIn, parseMarkdown, textOf } from './markdown.ts';

// The months, for the date a webpage was read.
const months = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December',
];

// The suffix of an ordinal that ends in 1, 2 or 3, other than 11, 12 and 13, by its last digit.
const ordinalSuffixes: readonly (string | undefined)[] = [undefined, 'st', 'nd', 'rd'];

// A name's first character, and the rest of it, so that a name can be cut to its first character, whether or not that's one UTF-16 code unit.
const firstCharacter = /^(.).*$/sv;

// The characters that would otherwise start Markdown's formatting in a reference's text.
const markdownSyntax = /[\\`*_\[\]<]/gv;

/**
Escapes the characters that Markdown would read as formatting, so a title is shown as written.
@param text - Text from a reference, such as its title.
@returns The text, with a backslash before each such character.
*/
function escaped(text: string): string {
	return text.replaceAll(markdownSyntax, String.raw`\$&`);
}

/**
Shortens given names to initials, as APA does: `Dan S.` to `D. S.`, and `Jean-Paul` to `J.-P.`.
@param given - Given names or initials, separated by spaces.
@returns The initials, each followed by a full stop.
*/
function initials(given: string): string {
	return given
		.split(/\s+/v)
		.map((name) => {
			return name
				.split('-')
				.map((part) => `${part.replace(firstCharacter, '$1')}.`)
				.join('-');
		})
		.join(' ');
}

/**
A person's name as the reference list gives an author: family name first, then initials.
@param person - The author.
@returns Their name, such as `Felsenthal, D. S.`.
*/
function inverted(person: Person): string {
	return person.given === undefined
		? person.family
		: `${person.family}, ${initials(person.given)}`;
}

/**
A person's name as the reference list gives an editor: initials first, then family name.
@param person - The editor.
@returns Their name, such as `D. S. Felsenthal`.
*/
function direct(person: Person): string {
	return person.given === undefined
		? person.family
		: `${initials(person.given)} ${person.family}`;
}

/**
Lists names as APA's reference list does: one alone, or all but the last separated by commas, then a comma, `&` and the last.
@param names - The names, as written, at least one.
@returns The list, such as `A, B, & C`.
*/
function ampersandList(names: readonly string[]): string {
	return names.length === 1
		? String(names[0])
		: `${names.slice(0, -1).join(', ')}, & ${String(names.at(-1))}`;
}

/**
Lists authors as APA 7's reference list does: up to 20, with `&` before the last, or the first 19, an ellipsis and the last.
@param people - The authors, in the work's order.
@returns The list, such as `Aziz, H., Brill, M., & Conitzer, V.`.
*/
function authorList(people: readonly Person[]): string {
	const names = people.map((person) => escaped(inverted(person)));
	return names.length > 20
		? `${names.slice(0, 19).join(', ')}, . . . ${String(names.at(-1))}`
		: ampersandList(names);
}

/**
Lists editors as APA 7's reference list does inside a chapter's reference.
@param people - The editors, in the book's order.
@returns The list, then `(Ed.)` or `(Eds.)`, such as `D. S. Felsenthal & M. Machover (Eds.)`.
*/
function editorList(people: readonly Person[]): string {
	const names = people.map((person) => escaped(direct(person)));
	const listed = names.length === 2 ? names.join(' & ') : ampersandList(names);
	return `${listed} (${names.length === 1 ? 'Ed.' : 'Eds.'})`;
}

/**
Ends a part of a reference with a full stop, unless it already ends with one, or with a question or exclamation mark.
@param part - The part, such as an author list or a title.
@returns The part, ending in punctuation.
*/
function sentence(part: string): string {
	return /[.?!]$/v.test(part) ? part : `${part}.`;
}

/**
Sets a title in italics, ending it as APA does: with a full stop, unless the title already ends with one, or with a question or exclamation mark.
@param title - The title, as the reference gives it.
@returns The title, emphasised and escaped, with its ending.
*/
function italicSentence(title: string): string {
	const italic = `_${escaped(title)}_`;
	return /[.?!]$/v.test(title) ? italic : `${italic}.`;
}

/**
An edition, as an ordinal, such as `2nd` or `11th`.
@param edition - The edition's number, from 2.
@returns The number with its English suffix, such as `2nd`.
*/
function ordinal(edition: number): string {
	const lastTwo = edition % 100;
	const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : (ordinalSuffixes[edition % 10] ?? 'th');
	return `${String(edition)}${suffix}`;
}

/**
A reference's date, as APA writes it in brackets: its year, or `n.d.` when it has none, with a letter after it when another reference by the same authors shares it.
@param year - The year, if the reference gives one.
@param letter - The letter that tells it apart, or `''`.
@returns The date, such as `2012a` or `n.d.`.
*/
function date(year: number | undefined, letter: string): string {
	if (year === undefined) {
		return letter === '' ? 'n.d.' : `n.d.-${letter}`;
	}
	return `${String(year)}${letter}`;
}

/**
Where to read a work: its DOI as a URL, or its URL.
@param work - A reference that may have a DOI, a URL, both or neither.
@returns The URL, or nothing when it has neither.
@example
```ts
const url = referenceUrl({ doi: '10.1257/jep.9.1.27' }); // 'https://doi.org/10.1257/jep.9.1.27'
```
*/
export function referenceUrl(work: {
	readonly doi?: string;
	readonly url?: string;
}): string | undefined {
	return work.doi === undefined ? work.url : `https://doi.org/${work.doi}`;
}

/**
Where to read a work, as an autolink.
@param work - A reference that may have a DOI, a URL, both or neither.
@returns The link, after a space, or `''` when it has neither.
*/
function link(work: { readonly doi?: string; readonly url?: string }): string {
	const url = referenceUrl(work);
	return url === undefined ? '' : ` <${url}>`;
}

/**
A date a webpage was read, as APA writes it.
@param accessed - The date, as `YYYY-MM-DD`.
@returns The date, such as `November 21, 2026`.
*/
function retrievalDate(accessed: string): string {
	const [year, month, day] = accessed.split('-', 3);
	return `${String(months[Number(month) - 1])} ${String(Number(day))}, ${String(year)}`;
}

/**
Writes a reference as APA 7's reference list does, in Markdown: titles that APA sets in italics are emphasised, and a DOI or URL is an autolink.
@param reference - The work to write, of any kind.
@param letter - The letter after its year that tells it apart from another reference with the same authors and year, or `''`.
@returns The reference, as one paragraph.
@example
```ts
apaReference({ id: 'pukelsheim-2017', type: 'book', authors: [{ family: 'Pukelsheim', given: 'Friedrich' }], year: 2017, title: 'Proportional representation: Apportionment methods and their applications', edition: 2, publisher: 'Springer' }); // 'Pukelsheim, F. (2017). _Proportional representation: Apportionment methods and their applications_ (2nd ed.). Springer.'
```
*/
export function apaReference(reference: Reference, letter = ''): string {
	switch (reference.type) {
		case 'article': {
			const volume = reference.volume === undefined ? '' : `_${escaped(reference.volume)}_`;
			const issue = reference.issue === undefined ? '' : `(${escaped(reference.issue)})`;
			const numbers = `${volume}${issue}`;
			const where = numbers === '' ? '' : ` ${numbers},`;
			return `${sentence(authorList(reference.authors))} (${date(reference.year, letter)}). ${sentence(escaped(reference.title))} _${escaped(reference.containerTitle)}_,${where} ${escaped(reference.pages)}.${link(reference)}`;
		}
		case 'chapter': {
			const edition =
				reference.edition === undefined ? '' : `${ordinal(reference.edition)} ed., `;
			return `${sentence(authorList(reference.authors))} (${date(reference.year, letter)}). ${sentence(escaped(reference.title))} In ${editorList(reference.editors)}, _${escaped(reference.containerTitle)}_ (${edition}pp. ${escaped(reference.pages)}). ${sentence(escaped(reference.publisher))}${link(reference)}`;
		}
		case 'book': {
			const titled =
				reference.edition === undefined
					? italicSentence(reference.title)
					: `_${escaped(reference.title)}_ (${ordinal(reference.edition)} ed.).`;
			return `${sentence(authorList(reference.authors))} (${date(reference.year, letter)}). ${titled} ${sentence(escaped(reference.publisher))}${link(reference)}`;
		}
		case 'legislation': {
			const version =
				reference.version === undefined ? '' : ` ${sentence(escaped(reference.version))}`;
			return `_${escaped(reference.title)}_ (${escaped(reference.jurisdiction)}).${version} <${reference.url}>`;
		}
		case 'webpage': {
			const author =
				reference.authors === undefined
					? escaped(reference.publisher)
					: authorList(reference.authors);
			const site =
				reference.authors === undefined ? '' : ` ${sentence(escaped(reference.publisher))}`;
			const where =
				reference.accessed === undefined
					? `<${reference.url}>`
					: `Retrieved ${retrievalDate(reference.accessed)}, from <${reference.url}>`;
			return `${sentence(author)} (${date(reference.year, letter)}). ${italicSentence(reference.title)}${site} ${where}`;
		}
	}
}

/**
Who wrote a work: its authors, or for a webpage that names none, the organisation that publishes it.
@param reference - A work with authors, which legislation doesn't have.
@returns The authors, or the organisation's name.
*/
function authorsOf(
	reference: Exclude<Reference, { readonly type: 'legislation' }>,
): readonly Person[] | string {
	return reference.type === 'webpage'
		? (reference.authors ?? reference.publisher)
		: reference.authors;
}

/**
The authors' names, as the reference list gives them, or the organisation's in their place, for sorting.
@param authors - The authors, or the organisation's name, from {@link authorsOf}.
@returns The names, such as `Felsenthal, D. S.`, separated by a character that sorts before any other but the one between a sort key's parts.
*/
function authorNames(authors: readonly Person[] | string): string {
	return typeof authors === 'string'
		? authors
		: authors.map((person) => inverted(person)).join('\u{1}');
}

/**
Who a reference names in the text, as APA's narrative citation does: one or two authors' family names, the first and `et al.` for more, or an organisation's name.
@param reference - The work whose authors to name, which legislation doesn't have: its title stands in their place.
@returns Its authors in the text, such as `Felsenthal and Machover`.
*/
function citedAuthors(reference: Exclude<Reference, { readonly type: 'legislation' }>): string {
	const authors = authorsOf(reference);
	if (typeof authors === 'string') {
		return escaped(authors);
	}
	const families = authors.map(({ family }) => escaped(family));
	switch (families.length) {
		case 1: {
			return String(families[0]);
		}
		case 2: {
			return `${String(families[0])} and ${String(families[1])}`;
		}
		default: {
			return `${String(families[0])} et al.`;
		}
	}
}

/**
Cites a reference as APA's narrative citation does, as a heading in the reference list gives it.
@param reference - The work to cite, of any kind.
@param letter - The letter after its year that tells it apart from another reference with the same authors and year, or `''`.
@returns The citation, such as `Felsenthal (2012)`, or `_Commonwealth Electoral Act 1918_ (Cth), Compilation No. 79` for an Act, whose version tells it apart from another version of the same Act.
@example
```ts
narrativeCitation({ id: 'tideman-1987', type: 'article', authors: [{ family: 'Tideman', given: 'T. N.' }], year: 1987, title: 'Independence of clones as a criterion for voting rules', containerTitle: 'Social Choice and Welfare', volume: '4', pages: '185–206' }, 'b'); // 'Tideman (1987b)'
```
*/
export function narrativeCitation(reference: Reference, letter = ''): string {
	if (reference.type === 'legislation') {
		const version = reference.version === undefined ? '' : `, ${escaped(reference.version)}`;
		return `_${escaped(reference.title)}_ (${escaped(reference.jurisdiction)})${version}`;
	}
	return `${citedAuthors(reference)} (${date(reference.year, letter)})`;
}

/**
The key a reference is sorted by in the list, as APA orders it: its authors' names, the first author's first, so that a work by one author comes before one by that author and others, or what stands in their place, then its year, with a work that has no year first, then its title. Accents and case are dropped, and parts are separated by characters that sort before any other, so that the order is the same on every machine.
@param reference - The work whose place in the list to find.
@returns A string that sorts where the work belongs.
*/
function sortKey(reference: Reference): string {
	const parts =
		reference.type === 'legislation'
			? [reference.title, reference.jurisdiction]
			: [
					authorNames(authorsOf(reference)),
					String(reference.year ?? 0).padStart(4, '0'),
					reference.title,
				];
	return parts
		.join('\u{0}')
		.normalize('NFD')
		.replaceAll(/\p{Mn}/gv, '')
		.toLowerCase();
}

/**
Orders references as APA's reference list does, comparing their {@link sortKey}s by UTF-16 code units, as `Array.prototype.sort` does by default, so that the order doesn't depend on a locale.
@param references - The references, in any order.
@returns The references, in the list's order.
*/
function listOrder(references: readonly Reference[]): Reference[] {
	return references
		.map((reference) => ({ reference, key: sortKey(reference) }))
		.toSorted((one, other) => Number(one.key > other.key) - Number(one.key < other.key))
		.map(({ reference }) => reference);
}

/**
Says who wrote a work and when, so that two works by the same authors in the same year can be told apart: its authors' family and given names, or the organisation that stands in their place, and its year. For legislation, its title, jurisdiction and version.
@param reference - The work.
@returns A string that's the same for two works exactly when APA gives them the same authors and year.
*/
function authorship(reference: Reference): string {
	if (reference.type === 'legislation') {
		return JSON.stringify([reference.title, reference.jurisdiction, reference.version]);
	}
	const authors = authorsOf(reference);
	const names =
		typeof authors === 'string' ? authors : authors.map(({ family, given }) => [family, given]);
	return JSON.stringify([names, reference.year]);
}

/**
Gives each reference that has the same authors and year as another a letter after its year, `a`, `b` and so on, in the list's order, as APA does.
@param references - The references, in the list's order.
@returns Each reference's letter, in the same order, or `''` where none is needed.
*/
function letters(references: readonly Reference[]): string[] {
	const keys = references.map((reference) => authorship(reference));
	return keys.map((key, index) => {
		const same = keys.filter((other) => other === key).length;
		const before = keys.slice(0, index).filter((other) => other === key).length;
		return same > 1 ? String.fromCodePoint(97 + before) : '';
	});
}

// The letter after a reference's year, as in `zwicker-2016a`, or after `n.d.`, as in `aec-nd-a`, which `letters` gives it to tell it from another work by the same authors in the same year.
const yearLetter = /(?<=\d)[a-z]$|(?<=-nd)-[a-z]$/v;

/**
The part of a reference's identifier that it shares with every other work by the same authors in the same year: all of it but the letter after the year.
@param id - The identifier, such as `zwicker-2016a`.
@returns The part, such as `zwicker-2016`.
@example
```ts
sameYearStem('zwicker-2016a'); // 'zwicker-2016'
```
*/
export function sameYearStem(id: string): string {
	return id.replace(yearLetter, '');
}

/**
Puts the references in the list's order, each with how a heading cites it.
@param file - The reference list.
@returns Each reference, with its narrative citation and the letter after its year, if any.
*/
function cited(
	file: ReferencesFile,
): { readonly reference: Reference; readonly letter: string; readonly citation: string }[] {
	const ordered = listOrder(file.references);
	const letterOf = letters(ordered);
	return ordered.map((reference, index) => {
		const letter = String(letterOf[index]);
		return { reference, letter, citation: narrativeCitation(reference, letter) };
	});
}

/**
Finds the references that two or more different works would share a heading with, such as two authors named Smith in 2017. APA tells those apart with initials or more of the authors' names, which this renderer doesn't write yet.
@param file - The reference list.
@returns Each narrative citation that more than one reference has, with their identifiers, in the list's order.
@example
```ts
const smith = { type: 'book', year: 2017, title: 'Votes', publisher: 'Springer' } as const;
repeatedCitations({ references: [{ ...smith, id: 'smith-jo-2017', authors: [{ family: 'Smith', given: 'Jo' }] }, { ...smith, id: 'smith-al-2017', authors: [{ family: 'Smith', given: 'Al' }] }] }); // [['Smith (2017)', ['smith-al-2017', 'smith-jo-2017']]]
```
*/
export function repeatedCitations(file: ReferencesFile): [citation: string, ids: string[]][] {
	const byCitation = new Map<string, string[]>();
	for (const { reference, citation } of cited(file)) {
		byCitation.set(citation, [...(byCitation.get(citation) ?? []), reference.id]);
	}
	return [...byCitation].filter(([, ids]) => ids.length > 1);
}

/**
One reference's lines on the reference list's page: a heading that cites it, whose id GitHub gives is the reference's identifier, then the reference itself.
@param entry - A reference, with its narrative citation and the letter after its year, or `''`, as {@link cited} gives them.
@returns The lines, each followed by a blank one.
*/
function section(entry: {
	readonly reference: Reference;
	readonly letter: string;
	readonly citation: string;
}): string[] {
	return [`## ${entry.citation}`, '', apaReference(entry.reference, entry.letter), ''];
}

/**
Writes the reference list's page, `docs/methods/references.md`, from `references.json`: a title, then each reference under a heading that cites it, in APA's order. {@link headingIds} gives each heading's id.
@param file - The reference list, as `readReferencesFile` gives it.
@returns The page's Markdown.
@example
```ts
const page = referencesPage({ references: [{ id: 'aec', type: 'webpage', title: 'Counting the votes', publisher: 'Australian Electoral Commission', url: 'https://www.aec.gov.au/' }] });
const last = page.split('\n').slice(-4); // ['## Australian Electoral Commission (n.d.)', '', 'Australian Electoral Commission. (n.d.). _Counting the votes_. <https://www.aec.gov.au/>', '']
```
*/
export function referencesPage(file: ReferencesFile): string {
	const entries = cited(file).flatMap((entry) => section(entry));
	return [
		'# References',
		'',
		'<!-- eslint-disable local/avoided-terms -- Titles are quoted as their works give them. -->',
		'',
		'The works that the method specs, catalogue entries and scenarios cite, in APA 7 style. `pnpm gen:references` writes this page from [`references.json`](references.json), so change that rather than this page ([README](README.md#references)).',
		'',
		...entries,
	].join('\n');
}

/**
Writes each reference as {@link apaReference} does, in plain text, for a reader that doesn't render Markdown: without emphasis, and with its DOI or URL as text.
@param file - The reference list, as `readReferencesFile` gives it.
@returns Each reference's text, by its identifier, with the letter after its year that the list gives it, if any.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const references = plainReferences({ references: [{ id: 'aec', type: 'webpage', title: 'Counting the votes', publisher: 'Australian Electoral Commission', url: 'https://www.aec.gov.au/' }] });
references.get('aec'); // 'Australian Electoral Commission. (n.d.). Counting the votes. https://www.aec.gov.au/'
```
*/
export function plainReferences(file: ReferencesFile): ReadonlyMap<string, string> {
	return new Map(
		cited(file).map(({ reference, letter }) => {
			const markdown = apaReference(reference, letter);
			return [reference.id, textOf(parseMarkdown(markdown, reference.id))];
		}),
	);
}

/**
Gives the id that GitHub gives each reference's heading on the page {@link referencesPage} writes, which a link's fragment names, so that the check can require each reference's identifier to be it.
@param file - The reference list.
@returns The heading's id, by the reference's identifier.
@example
```ts
const ids = headingIds({ references: [{ id: 'aec', type: 'webpage', title: 'Counting the votes', publisher: 'Australian Electoral Commission', url: 'https://www.aec.gov.au/' }] }); // new Map([['aec', 'australian-electoral-commission-nd']])
```
*/
export function headingIds(file: ReferencesFile): ReadonlyMap<string, string> {
	const page = referencesPage(file);
	const headings = headingsIn(parseMarkdown(page, 'docs/methods/references.md')).filter(
		({ depth }) => depth === 2,
	);
	return new Map(
		cited(file).map(({ reference }, index) => [reference.id, String(headings[index]?.id)]),
	);
}

/** A reference that a JSON file in docs/methods/ cites, a catalogue entry or a scenario, with a JSON Pointer to the citation. */
export interface SourceCitation {
	/** Where the citation is in the file, such as `file/criteria/0/sources/1/reference`. */
	readonly pointer: string;
	/** The reference's identifier. */
	readonly reference: string;
}

/**
Lists the references in a list of sources, read as `citationsOf` reads them.
@param sources - The list, as parsed, whatever its type.
@param pointer - A JSON Pointer to the list, such as `file/proportional/sources`.
@returns Each source's reference that's a string, with a JSON Pointer to it, in the list's order.
*/
function sourceCitations(sources: unknown, pointer: string): SourceCitation[] {
	return itemsIn(sources).flatMap((source, index) => {
		const { reference } = fieldsIn(source);
		return typeof reference === 'string'
			? [{ pointer: `${pointer}/${String(index)}/reference`, reference }]
			: [];
	});
}

/**
Lists each reference that a catalogue entry or a scenario cites, with a JSON Pointer to the citation. It reads the file without today's schema, so that one from where the branch left the main branch, which an older schema accepted, can still be compared, and it leaves out a citation whose reference isn't a string.
@param contents - The catalogue entry or scenario, as parsed, whatever its shape.
@returns The citations, in the file's order.
@example
```ts
const citations = citationsOf({ sources: [{ reference: 'black-1958' }] }); // [{ pointer: 'file/sources/0/reference', reference: 'black-1958' }]
```
*/
export function citationsOf(contents: unknown): SourceCitation[] {
	const { proportional, criteria, sources } = fieldsIn(contents);
	return [
		...sourceCitations(sources, 'file/sources'),
		...sourceCitations(fieldsIn(proportional).sources, 'file/proportional/sources'),
		...itemsIn(criteria).flatMap((criterion, index) =>
			sourceCitations(fieldsIn(criterion).sources, `file/criteria/${String(index)}/sources`),
		),
	];
}

/**
Lists the references that citations cite.
@param citations - The citations, as `citationsOf` lists them.
@returns The references' identifiers.
@example
```ts
const cited = referencesCitedBy([{ pointer: 'file/sources/0/reference', reference: 'black-1958' }]); // new Set(['black-1958'])
```
*/
export function referencesCitedBy(citations: readonly SourceCitation[]): ReadonlySet<string> {
	return new Set(citations.map(({ reference }) => reference));
}
