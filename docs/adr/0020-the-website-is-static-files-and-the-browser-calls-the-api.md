---
status: accepted
---

# The website is static files, and the browser calls the API itself

Every page of the website is built ahead into plain files, and a visitor's browser asks the API for what isn't known until then, such as a count of their own ballots. There's no server of the website's own. nginx, which already runs on the production server, serves the files.

A page that counts ballots needs nothing that only a server could give it. Any browser may call the API ([API conventions](../api-conventions.md)), so a server between them would be one more thing to keep running and up to date. It would also stand between a visitor and the count. The API limits each address by what its requests cost ([ADR 0018](0018-the-sandboxs-limits-are-part-of-the-apis-contract.md)), and with a server in the middle, every visitor's requests would come from one address.

What is known when a page is built goes into its file. The scenarios and the voting methods come from the same files that the API serves them from, [`scenarios.json`](../../packages/api/scenarios.json) and [`catalogue.json`](../../packages/api/catalogue.json), so the page that compares voting methods asks the API only to count. It shows the opening scenario without JavaScript, and while the API is busy or down. It also leaves an address's whole allowance for counts, which matters to a class that shares one address.

## Considered Options

- **A Node server that makes each page when it's asked for**: rejected. It would be a second service to deploy, watch and patch, and the API would see one address for every visitor unless it trusted that server to say who asked.

- **Asking the API for the scenarios and the voting methods too**: rejected, for the reasons above. The page would always have the API's latest, but neither changes without a commit here.

## Consequences

- A new or changed scenario reaches the page when the website is next built and deployed. The website and the API are deployed separately, so the page can offer a scenario that the API doesn't list yet, but never one that it can't count, unless the scenario uses a voting method newer than the deployed API.

- A page can't show anything that depends on who's asking until its code has run in the browser. The page is there without JavaScript, but a count isn't.
- A page whose address holds something not known when it's built, such as a poll's identifier in phase 5, needs one file that serves for all of them.
- Each page carries its own content security policy, which allows only what the website itself serves, and the API. Every page has to allow the API, whether or not it counts ballots: following a link inside the website doesn't load a new document, so the policy of the first page that a visitor opens stays in force. A policy inside a page can't stop another site from framing it, so nginx sends the header that does.
- nginx serves every file as it is, so going back to an earlier version of the website is a matter of building an earlier commit.
