---
status: accepted
---

# The website is source-available, under a licence of its own

[The website](../../packages/website/README.md) and its [design system](../../packages/design-system/README.md) are under [a licence of their own](../../packages/design-system/LICENSE.md). Anyone may read them, and run them on their own computer to check them or to propose a change. Only Sam Janda, who holds the copyright, and any business that Sam runs may use them for anything else. The rest of the repository stays under Apache-2.0, including the API, the engine, the schemas and the verifier, which are what it takes to count a poll and to check one.

The maintainer wants the website to be theirs alone to run, and under Apache-2.0 anyone could run a copy of it. It's in the public repository all the same, so that the people who vote on its pages can read them, and anyone can propose a change. That makes it source-available and not open source, since the [Open Source Definition](https://opensource.org/osd) allows no limit on who may use a program, or for what.

## Considered Options

- **Apache-2.0 for the website too**: rejected, since it lets anyone run the website.
- **A published source-available licence**, such as [PolyForm Strict](https://polyformproject.org/licenses/strict/1.0.0): rejected. It permits any noncommercial purpose, so most clubs and associations could run the website under it.
- **A private repository for the website**: rejected. Voters couldn't read the pages they vote on, and nobody else could propose a change to them.

## Consequences

- Another operator can deploy the API (ADR 0005), but needs pages of its own, or permission to use these. From phase 5 that's most of what a voter sees, since they enrol and vote on pages.
- Whatever has been pushed under Apache-2.0 stays available under it, so the licence went into the repository before the first file it covers.
- Contributors keep the copyright in their changes. By proposing one, they let the maintainer use it as part of Polled Answer, and let others do so. There's nothing to sign.
- GitHub's terms let its users view and fork any public repository, whatever its licence says.
- The header of each file of TypeScript, JavaScript or Svelte names its licence, and lint checks that it's the right one for the file's folder. `pnpm check:design-system` checks the design system's stylesheets. Code that the API needs as well belongs in a package under Apache-2.0, since nothing that another operator deploys can depend on the design system or the website. `pnpm check:dependencies` checks that the API doesn't.
