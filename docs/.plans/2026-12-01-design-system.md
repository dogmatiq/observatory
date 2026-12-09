# Adopting the design system

## Context

[`@dogmatiq/design-system`] is the npm package of Dogmatiq's design system — the
rules, tokens and components that its web interfaces share. It's built in the
[design-system repository]. Version 0.1.0 holds the tokens, a theme for Tailwind
CSS and the fonts, and version 0.2.0 adds the icons of Dogma's concepts and the
first components. The design system also has component notes, a document that
says how each shared component looks, which isn't in that repository yet.

The Observatory draws from hand-made copies of the tokens and the theme, and has
its own versions of things that a design system can provide. This plan moves the
Observatory onto the package, removes what the design system already decides,
and says where each component belongs.

## Where each decision is written

Each decision is written in one place.

| What is decided | Where it's written |
| --------------- | ------------------ |
| Colors, fonts, the shadow and the base styles of a page | The package's tokens and Tailwind theme |
| How a shared component looks and behaves | The component notes, then the component itself |
| What the Observatory's views mean, and rules that cut across them | [docs/ui-design.md] |
| One component of the Observatory's own | Its doc comment |

- The Observatory doesn't repeat a rule of the design system. It names the token
  or the component, and writes down only what it adds, and where it departs from
  the rule and why.
- Where the design system falls short, change it there instead of overriding it
  here.
- A rule of the Observatory's that suits any application is proposed to the
  design system.
- Work in the design-system repository needs James's go-ahead, as work in any
  other repository does.

## Where a new component belongs

The design system's own review decides whether a component goes in, by whether
it applies to any application. The rule here, which James decided on 1 December,
says only what the Observatory proposes to it, and when. Before building a
control, a surface or an icon, take the first of these that applies:

1. **The design system has it.** Use it. If it falls short, change it there.
2. **It's about what the Observatory observes** — engines, their figures and how
   far each is trusted, or the addresses of the Observatory's pages. It stays
   here, built from the design system's components and tokens.
3. **Another Dogmatiq interface has it or needs it too.** Propose it to the
   design system before building it here. If the design system can't take it
   yet, build it here as the last step says. The website shows some of what is
   shared, but not all of it. An interface that can't use React components, such
   as a static site, counts only for the component notes.
4. **It's worth promoting early.** Nothing else needs it yet, but it's very
   likely that something will, and products benefit from it looking and behaving
   the same. If James agrees that both are true, treat it as the third step
   says.
5. **Otherwise** build it here with nothing in it about the Observatory, and
   propose it once another interface needs it.

A component that is only partly about the Observatory is split. Its look and its
keyboard behavior belong in the design system, and the Observatory passes in the
words and the data.

Anything that is to be promoted to the design system, such as a component or a
rule, gets a GitHub issue in the [design-system repository], and only there. The
floating components below are the exception: James decided on 1 December to
settle every question about each on a prototype first, and then to propose them
all in one pull request there.

Before a component is proposed as a shared one, James is shown it in a browser,
with an explanation of exactly what it is and what it isn't.

A component that comes under the last step is added to the list below of those
that only the Observatory needs.

## Today's components

These follow from the rule above.

### For the design system

| Here | What moves | What stays |
| ---- | ---------- | ---------- |
| `TitleBar.tsx` | The bar. The wordmark and the lockup, which sets the wordmark and the product's name side by side, are taken from the package | The trail, the search, the page's links and the flag for stopped updates, which a page passes in |
| `ThemeToggle.tsx`, `lib/theme.ts`, the script in `index.html` | The control, as `DarkModeSwitch`, and applying the stored theme before the page is drawn | Nothing |
| `Icon.tsx` | The icons of Dogma's concepts, and the application icon | Icons that only the Observatory uses, such as the globe, the moon and the chart |
| `MetricTile.tsx`, `HandlerDigest.tsx`, `SiteView.tsx` | The surface of a card, as `Card` | What's on it |
| `ErrorBoundary.tsx` | How a notice of a failure looks | Catching the failure |
| Buttons and links | Those of a kind that the design system has | The rest, such as small buttons |
| `Popover.tsx`, `Tooltip.tsx`, `lib/topLayer.ts` | `FloatingSurface`, `FloatingLayer` and `Tooltip`. James agreed on 1 December to propose them together and on 2 December to pare the pull request to `FloatingSurface`, so the other two follow in pull requests of their own. How cut-short text gets a tooltip isn't decided: James decided on 2 December that it isn't a `whenTruncated` flag of `Tooltip`, because that changes too much, including how the Tab key reaches the text | The popover, which cards open with |

`FloatingSurface` and `FloatingLayer` are primitives, so they aren't in the
package's root: they're imported from `@dogmatiq/design-system/primitive`.
`primitive/` is there so that rules can be written about all primitives (James,
2 December). It has no `appearance` and `behavior` subdirectories, because a
primitive is chosen by its role, not by whether it is made from looks or
behavior (James, 2 December).

`FloatingTrigger`, a primitive that `Tooltip` is built on, decides when content
is open beside an element and holds the timers, the closing and the
one-open-at-a-time rule (James, 3 December). It is for a hovercard to share too,
but it has no hovercard to design against yet. It does nothing that is only for
a tooltip, so `Tooltip` sets the Tab stop and `aria-describedby` itself. Three
things in the Observatory's `Popover` that a hovercard needs aren't in it, and
are to be added with the hovercard: focus moving into the card without closing
it, SVG elements as the child, and pointing the card at the pointer's position.

`Tooltip` is to take one statement (James, 1 December). An alert flag's tooltip
lists each status that applies. When the Observatory took the component on 3
December, the flag joined the statuses into one statement, with a space between
them, and has no list.

A cut-short name that's a link is to have a tooltip for a mouse and the keyboard,
which a tap doesn't open (James, 1 December). What [docs/ui-design.md] says about
names that are links changes when the Observatory takes the design system's
answer for cut-short text. The Observatory keeps its own `TruncatedText` until
then.

Cut-short text isn't for headings, titles or labels, which should wrap, so the
names that head the Observatory's cards need another solution, which is still to
be found (James, 1 December).

`Card` is the surface that the Observatory draws its tiles and digests on
(James, 4 December), proposed in
[dogmatiq/design-system#14](https://github.com/dogmatiq/design-system/pull/14).
It is an `article` element, because it holds one group of content that makes
sense on its own (James, 4 December). It has no padding, clips its content and
is positioned, so that content along a card's edge follows its corners. A `tone`
of `accent`, `warning` or `critical` draws a line of that color along the
card's top edge, built into its shadow, because a class from outside can't add
it. A card that has the `id` that the URL's fragment names is outlined. The
`Explorer` is a `nav` and the `SkyCanvas` is a `section` that is an image, so
neither is a card, and they keep drawing their own raised surface. A card that
is a link, `LinkCard`, waits until a running application has one, and none does:
no tile is a link today. `InfoCard.tsx` is not a card. Its content sits on a
popover's box. The Observatory calls the surface a card and the box of a popover
a popover, and no longer says "panel".

`DarkModeSwitch` is proposed in
[dogmatiq/design-system#15](https://github.com/dogmatiq/design-system/pull/15)
to replace the Observatory's `ThemeToggle`. It is one switch, named "Dark mode",
that chooses the theme, light or dark, and not the Observatory's
button that cycles through automatic, light and dark, because one of those three
steps changes nothing that the viewer can see (James, 4 December). It is called
`DarkModeSwitch`, not `ThemeToggle`, because the name then says what on means
(James, 4 December). A click stores the theme it changes the page to, except
when that is the browser's own theme, and then it removes the stored theme, so the
page follows the browser again. Its look is a conventional switch with a sun or
a moon in the thumb (James, 4 December). A general `Switch` waits until a second
control needs one. The stored value is named `dogmatiq-theme`, not
`observatory-theme`. The package gives the script that applies the stored theme
before the page is drawn as `themeInitScript`, and as the Vite plugin
`dogmatiqTheme`, so the Observatory's script in `index.html` and its
`lib/theme.ts` go when it adopts the switch, once a release has it (James,
4 December).

The icons of Dogma's concepts were merged on 3 December in
[dogmatiq/design-system#9](https://github.com/dogmatiq/design-system/pull/9)
and [dogmatiq/design-system#10](https://github.com/dogmatiq/design-system/pull/10),
and released in 0.2.0. They are `DogmaApplicationIcon`, `DogmaEngineIcon`,
`DogmaClusterIcon`, `DogmaClusterNodeIcon`, `DogmaQueueIcon`,
`DogmaEventStreamIcon`, `DogmaMessageIcon`, `DogmaMessageEnvelopeIcon`,
`DogmaSiteIcon` and `DogmaWorkloadIcon`, and `DogmaHandlerKindIcon`,
`DogmaMessageKindIcon` and `DogmaConcurrencyPreferenceIcon`, which each take a
prop that chooses the icon. The node icon is the cluster icon with one box
filled, so it moves to the design system and out of the Observatory's
`Icon.tsx`. The general icons, such as copy and check, are not components of the
design system. The Observatory imports them from `lucide-react` and has deleted
its hand-drawn copies in `Icon.tsx` (James, 3 December). The icons take no color of
their own and draw in the text color (James, 3 December). The documentation of
each icon gives the reason for its picture.

### Needed only by the Observatory so far

- `Popover.tsx` and `Hovercard.tsx`, a card about one thing that opens as a
  tooltip does. James decided on 1 December to keep the card apart from
  `Tooltip`, to draw both above a modal dialog, and to leave cards out of what is
  proposed.
- `Identifier.tsx`, an ID with a button that copies it.
- `Sparkline.tsx` and `StackedBar.tsx`, the charts.
- `Presence.tsx` and `Glitch.tsx`, the effects.
- `NameLink.tsx`, a name that links, with a chevron.
- The dialogs of `Search.tsx` and `Explainer.tsx`. Promoting a dialog that
  handles the keyboard was set aside on 1 December, while the fundamentals are
  sorted out.
- The tree of `Explorer.tsx`.

### About what the Observatory observes

Everything else: the views and their tiles and digests, the trail, the figures,
readouts and flags, the heartbeat chart, the survey, the skies, and what the
explorer, the search and the explainers say.

## Tasks

Each task ends in a review.

- [x] **Take the theme from the package.** [0d185bc](https://github.com/dogmatiq/observatory/commit/0d185bc)
  - Add `@dogmatiq/design-system` at `^0.1.0`. Remove the two
    `@fontsource-variable` packages and their imports, as the package brings
    those fonts. Gaegu stays.
  - Import the package's Tailwind theme in [web/index.css], and delete
    `web/tokens.css` and `web/tailwind.css`.
  - Delete from `web/index.css` what the package or Tailwind now sets: the
    root's `accent-color`, the body's background, text color and font, the focus
    ring, the font of code, and the text size adjustment. The link rules stay,
    because the theme doesn't style links.
  - Change what [docs/ui-design.md] and `web/index.css` say about the copies and
    the fonts.
  - pnpm waits until a version is a day old before it installs it. A new
    `pnpm-workspace.yaml` excludes `@dogmatiq/*` from the wait, because the
    Observatory shouldn't wait for its own packages (James, 3 December).
  - Show the pages before and after.
  - Ask to close [observatory#4] and [observatory#7].
  - Done: `make precommit` passes, and the pages look different in only two
    ways. The search box's placeholder has a contrast of 5.27:1 in light, up
    from 3.37:1, and italic text uses the italic font instead of slanted upright
    letters.
  - Checked on 3 December with `@dogmatiq/design-system` 0.1.0 from npm: the
    computed styles of eight states of the page, in light and dark, differed
    only in the placeholder's color, in the text color of the `html` element,
    which draws nothing itself, and in the italic font that the survey now
    loads. `make precommit` passes. Not checked: Safari and Firefox.
- [ ] **Cite the design system's rules instead of repeating them.** The rules in
  [docs/ui-design.md] were replaced on 10 December. The two issues are left.
  - In the "Look" section of [docs/ui-design.md], replace the rules for text
    colors, weights, focus and links with a citation. Keep what only the
    Observatory decides, such as what it draws in `foreground-obscured` and the
    weight of a card's small label, and keep its departures: the failing count,
    the search box's field and the links in the survey's annotations.
  - Follow the notes on links in running text, which are always underlined. The
    survey's annotations are the only such links, and stay as they are.
  - Remove the rule that icons follow Lucide's design guidelines.
  - In the section "Making the components enforce these rules", say that shared
    components are designed in the design system. The section still collects
    ideas for the Observatory's own components.
  - Ask to close [observatory#5], saying what of it the design system now
    covers, and propose the rest to the design system. Say on [observatory#6]
    that shared components are shown there, which leaves the Observatory's own.
  - Done: no rule in `docs/ui-design.md` or `web/index.css` repeats one of the
    design system's.
- [x] **Propose the floating components.** [dogmatiq/design-system#6](https://github.com/dogmatiq/design-system/pull/6)
  - Show each on a prototype page, saying what it is and what it isn't, and
    settle its open questions one at a time.
  - Open one pull request in the design system, with a commit for each component
    and its stories. The design system's `docs/components.md` is a to-do list of
    notes for components that aren't built yet, so a component adds no note to
    it, and removes the note it was built from (James, 2 December).
  - James pared the pull request to `FloatingSurface` on 2 December. The work on
    `FloatingLayer` and `Tooltip` is kept in the branch
    `floating-components-full` of the clone, to be proposed after it.
  - The pull request was merged on 2 December. `FloatingLayer` was merged in
    [dogmatiq/design-system#7](https://github.com/dogmatiq/design-system/pull/7)
    on the same day.
    `Tooltip` was merged without `whenTruncated`, with the primitive
    `FloatingTrigger` that it is built on, in
    [dogmatiq/design-system#8](https://github.com/dogmatiq/design-system/pull/8)
    on 2 December.
  - Done: all three pull requests are merged.
- [ ] **Take each component from the package as it's released,** with a review
  for each release that adds any.
  - Replace the Observatory's own, delete it and its tests, and change in the
    design system whatever doesn't fit.
  - A component brings its own look, such as 8 pixel corners. Show the pages
    before and after. On 10 December James asked that the Observatory not repeat
    the package's decisions, so all its controls have the package's corners.
  - Taken from 0.2.0 so far (3 December): the Dogma concept icons, the site icon
    in place of the pin, and `Tooltip`. The Observatory's `Icon` now draws
    those from the package and the general icons from `lucide-react`, and the
    tooltip of the alert flag and of the concurrency icon is the package's. The
    title bar's brand is the package's `DogmatiqLockup` at `text-sm`, with no
    sizes or colors of the Observatory's own, and `Logo.tsx` is deleted. The
    Observatory keeps `TruncatedText`, which gives cut-short text a tooltip of
    its own, and `Popover` and `Hovercard`, which a hovercard still needs.
  - Taken from 0.3.0 and 0.3.1 so far (5 December): the new import paths,
    which match the package's directories. The components come from
    `@dogmatiq/design-system/components`, and the theme from
    `@dogmatiq/design-system/theme/tailwind.css`. The title bar's switch is
    `DarkModeSwitch`, which replaces `ThemeToggle` and `lib/theme.ts`. The
    plugin `dogmatiqTheme` in `vite.config.ts` puts the script that applies the
    stored theme in the page, in place of the one in `index.html`. The stored
    value is now `dogmatiq-theme`, so a viewer who chose a theme in the
    Observatory chooses it once more. Version 0.3.1 changes two looks that the
    Observatory takes without any change of its own: the switch no longer fills
    its track with the accent color, and `DogmaMessageIcon` is an envelope with
    two lines trailing behind it, in place of a speech bubble.
  - Taken from 0.4.0 (10 December), as [the cutover plan] says: `Card` for the
    tiles and digests, `Link`, `StartLink` for "Explore", `FloatingSurface`,
    `FloatingLayer` and the corner sizes. No sentence has a link that
    `InlineLink` would draw, and `Button` has nothing to replace.
  - Buttons (3 December): `Button`, in the kinds `primary`, `secondary` and
    `danger`, was merged in
    [dogmatiq/design-system#11](https://github.com/dogmatiq/design-system/pull/11)
    and isn't released yet. The Observatory has nothing to replace with it. Its
    only primary-looking control, "Explore" on the survey, is a link, and
    `Button` draws only a `<button>`. Its other buttons are small, which the
    notes leave to each product.
  - Links (James, 3 December): two components follow the button in a pull
    request of its own, not a theme rule for `a`. `InlineLink` is for a link in
    a sentence. It is always underlined, thin until pointed at, because the
    accent has under 3:1 contrast against the body text in both color modes, so
    WCAG 1.4.1 needs more than color. `Link` is for a list item or a heading,
    and is underlined on hover. Many of the Observatory's links aren't content
    links. The Observatory's link rules in `web/index.css` move to `Link` when
    it is taken, and `docs/ui-design.md` stops saying that a link in a line of
    text is underlined only while pointed at.
  - Done: everything under "For the design system" comes from the package.

## Checked on 1 December 2026

A scratch copy of the Observatory used the files of the `v0.1.0` tag, in place
of an install from npm, with the changes for taking the theme from the package.

- `make test` passed.
- The computed styles of eight states of the page, in light and dark, differed
  in the placeholder's color and in the text color of the `html` element, which
  draws nothing itself. The survey also loaded the italic font. Those eight
  still had the Observatory's font and text size adjustment rules. Four of them,
  compared again with those rules deleted, differed in the same way.
- Not checked: an install from npm, Safari and Firefox.

## Updates to the package

Dependabot merges a minor or patch update of any `@dogmatiq` package by itself
once the checks pass, and treats 0.2.0 as a minor update. This stays so for the
design system (James, 1 December): a change of look is approved in the design
system's own review, and the Observatory doesn't review it again. The settings
of Dependabot are generated by [dogmatiq/repos].

<!-- references -->

[`@dogmatiq/design-system`]: https://www.npmjs.com/package/@dogmatiq/design-system
[design-system repository]: https://github.com/dogmatiq/design-system
[docs/ui-design.md]: ../ui-design.md
[dogmatiq/repos]: https://github.com/dogmatiq/repos
[observatory#4]: https://github.com/dogmatiq/observatory/issues/4
[observatory#5]: https://github.com/dogmatiq/observatory/issues/5
[observatory#6]: https://github.com/dogmatiq/observatory/issues/6
[observatory#7]: https://github.com/dogmatiq/observatory/issues/7
[the cutover plan]: 2026-12-06-card-link-button-cutover.md
[web/index.css]: ../../web/index.css
