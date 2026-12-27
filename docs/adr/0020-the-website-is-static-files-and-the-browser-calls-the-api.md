---
status: accepted
---

# The website is static files, and the browser calls the API itself

Every page of the website is built ahead into plain files, and a visitor's browser asks the API for what a page shows. There's no server of the website's own. nginx, which already runs on the production server, serves the files.

A page that counts ballots needs nothing that only a server could give it. Any browser may call the API ([API conventions](../api-conventions.md)), so a server between them would be one more thing to keep running and up to date. It would also stand between a visitor and the count. The API limits each address by what its requests cost ([ADR 0018](0018-the-sandboxs-limits-are-part-of-the-apis-contract.md)), and with a server in the middle, every visitor's requests would come from one address.

## Considered Options

- **A Node server that makes each page when it's asked for**: rejected. It would be a second service to deploy, watch and patch, and the API would see one address for every visitor unless it trusted that server to say who asked.

## Consequences

- A page can't show anything that depends on who's asking until its code has run in the browser. The page is there without JavaScript, but a count isn't.
- A page whose address holds something not known when it's built, such as a poll's identifier in phase 5, needs one file that serves for all of them.
- Each page carries its own content security policy, which allows only what the website itself serves and, on a page that calls it, the API. A policy inside a page can't stop another site from framing it, so nginx sends the header that does.
- nginx serves every file as it is, so going back to an earlier version of the website is a matter of building an earlier commit.
