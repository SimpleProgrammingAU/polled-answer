# SiteFooter

The bottom of every page: who built the site, the Acknowledgement of Country, links to pages about the site, and the switch between light and dark.

- **The links** lead to pages about the site itself, such as the one on AI. They have a line of their own under the Acknowledgement of Country, so that nothing runs on from it. `aria-current="page"` tells a screen reader which one the visitor is on. It looks like the others, since the page's title already says so.
- **The switch** has three choices, and starts on Device, which follows the visitor's device. Light and Dark set `data-theme` on the `html` element to `light` or `dark`, and Device removes it.
- **The choice is remembered only in the visitor's browser.** Read it before the page is first drawn, so that the page doesn't flash the wrong colours.
- **Simple Programming is named here** and nowhere else on a page. The page on AI is the one exception: the rules it links to are Simple Programming's, so the link says whose they are.
