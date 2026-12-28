# Notice

Something the visitor should know, in a box that stands apart from the page.

- **Information** (`pa-notice`) is true whatever they do next, such as that nothing they enter is kept.
- **A warning** (`pa-notice-warning`) is something to know before they go on, such as what a change will undo. Put it above the button it's about.
- **An error** (`pa-notice-error`) is something that failed. Say what happened, what's still safe and what to try. Give it `role="alert"` when it appears after the page has loaded.

Every kind has an icon, and starts with a heading, so its colour is never the only sign. No kind is ever about how an option did.

A notice that needs an answer, such as whether to clear what the visitor entered, has its buttons under its words. It takes the keyboard's focus when it appears, with `role="group"` and its heading as its name.

Two notices together are too many. Choose the one that matters.
