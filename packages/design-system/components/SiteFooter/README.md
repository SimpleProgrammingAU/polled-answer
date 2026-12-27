# SiteFooter

The bottom of every page: who built the site, the Acknowledgement of Country, and the switch between light and dark.

- **The switch** has three choices, and starts on Device, which follows the visitor's device. Light and Dark set `data-theme` on the `html` element to `light` or `dark`, and Device removes it.
- **The choice is remembered only in the visitor's browser.** Read it before the page is first drawn, so that the page doesn't flash the wrong colours.
- Simple Programming is named here and nowhere else on the page.
