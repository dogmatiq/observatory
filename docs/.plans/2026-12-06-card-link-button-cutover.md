# Taking everything that the design system has

## Context

[Adopting the design system] says to take each component from the package as it
is released. On 10 December James asked that the Observatory use everything
that it can from the package, and not repeat its decisions. This plan says which
parts of the Observatory the package replaces, which parts stay the
Observatory's own, and in which order the cutover goes. It covers every
surface, every `<a>` and every `<button>` in `web/`, and the sizes of corners.

The design system's component notes say how each shared component looks. A
component's own doc comment says the same, and this plan cites it.

## Where each component goes

### `Card`

`Card` is the raised surface, an `article`, with an optional line of color along
its top edge, `tone`.

It replaces the surface of:

- `MetricTile`, which draws the four tiles of the cluster view and the three
  tiles of a site's view.
- `HandlerDigest`, the card of a handler.
- The digest of an application in `SiteView`, which is an `article`.

The tile's `accent` becomes a `tone`: `"failing"` is `"warning"` and `"bad"` is
`"critical"`. The Observatory has no use for the tone `accent`.

The surface and the line of a `Card` are the ones that the Observatory draws
now: `shadow-raised`, `rounded-card`, and an `inset-shadow` along the top edge
for a tone. A card outlines itself when its `id` is the URL's fragment. None of
the Observatory's cards has an `id`, so that changes nothing.

These stay the Observatory's own, because they aren't cards:

- The `Explorer`, which is a `nav`, and the `SkyCanvas`, which is a `section`
  that is an image. They keep drawing their own raised surface, so they keep
  `cardClasses` and `raisedClasses`, in a module of their own in place of
  `MetricTile.tsx`.
- The boxes of the popover, the dialogs of `Search` and `Explainer`, and the
  notice of `ErrorBoundary`.

A tile or a digest can be a link today: it takes an `href`, becomes an `a`, and
is outlined when pointed at. `Card` has no such form, and the design system's
`LinkCard` waits until a running application has one. No page passes an `href`
to a tile or a digest, because `App.tsx` gives `ClusterPage` no `links`. Only
tests pass one, and the explainers pass `undefined`. The first decision below
settles whether the Observatory keeps this form.

### `Link` and `InlineLink`

`Link` is for a link that stands on its own, such as a list item or a heading.
`InlineLink` is for a link in a sentence, and is always underlined.

Two places draw the accent link that the global `a` rule in [web/index.css]
gives, and both are links that stand on their own:

- The list of links in `LinksPage`.
- "Go to the clusters" in `Message`.

Both become `Link`. It differs from the global rule in two ways: its underline
has `underline-offset-[0.1em]` where the rule has `0.2em`, and
`hover:decoration-2` makes the underline thicker while the link is pointed at.

No sentence has an accent link, so `InlineLink` has no use today. The links in a
sentence that the Observatory has are the attributions of the quotes, in the
survey and in the moon's card. Those are deliberately quiet, in the subtle text
color with a faint underline, which [docs/ui-design.md] records. They stay as
they are.

The other links keep their own look, and each sets its own color and underline
already: the links of the title bar and its brand, the trail, `NameLink`, the
explorer's rows, the search's options, the heading link on the applications page
and the links in an annotation. The first sentence in the Observatory that has
an accent link takes `InlineLink`.

Once no link relies on the global `a` rule, it goes. A link then has only the
look that it asks for, and the `no-underline hover:no-underline` that about
eight links carry only to cancel the global rule go with it.

### `Button`

Nothing in the Observatory is replaced by `Button`. It has three variants, all
the same size, and draws a `<button>`, which isn't for going to another page.
These are the Observatory's buttons:

| Button | Why it isn't a `Button` |
| ------ | ----------------------- |
| Show and hide the explorer, fold and unfold a tree row, copy an identifier, close a dialog | Icon buttons, with no words, and the hover fills only the icon's box |
| The explain markers, the numbered markers and the notes of an annotation, the backdrop of a dialog | Each is drawn for one place on the survey or in an explainer |
| The search box's trigger | A secondary look, but small, with a key's hint inside. The component notes leave a small size to each product |
| "Explore" on the survey | A primary look, but it goes to another page, so it is a link. `StartLink`, below, replaces it |

### `FloatingSurface` and `FloatingLayer`

`FloatingSurface` is the box of content that floats above a page. The
Observatory repeats it as `popoverClasses`, without its shadow. The box of
`Popover` and the note that `CopyButton` shows both become a `FloatingSurface`.

`FloatingLayer` places content beside an element. The note of `CopyButton` uses
it. `Popover` can't, because it centers on the pointer and can attach to an SVG
element, which `FloatingLayer` can't.

### Corners

The design system gives controls `rounded-lg` and cards `rounded-xl`. The
Observatory has its own `--radius-control`, which is 7 pixels where
`rounded-lg` is 8, and `--radius-card`, which is the same as `rounded-xl`. Both
go, and the classes of the design system take their place.

### Parts that stay

The title bar, the notice of a failure and the tooltip of cut-short text have
nothing in the package to replace them.

## Decisions

These are James's, and are settled before the tasks that depend on them.

- **Do the tiles and digests stay able to be links?** Decided: no. No page uses
  the form, `Card` can't draw it, and keeping it would keep a second surface
  just for it. Dropping it removes the `href` of the tiles and digests,
  `linkedCardClasses`, `OverviewLinks`, and the `links` that pass it down. A
  `LinkCard` comes back when a page has a card that is a link.
- **Does `Link` take the looks of `Button`?** Decided: yes. The component
  decides whether a control goes or acts, and `variant` decides how much weight
  it has, so `Link` takes a `variant` of `primary`, `secondary` or `tertiary`,
  drawn as the same looks of `Button`. `variant` is optional, and a `Link`
  without one is the plain text link. A page has at most one primary look,
  counting `Button`, and a modal dialog counts on its own. `variant` changes
  only the look, so a link draws no arrow of its own. There is no `danger`,
  because going somewhere isn't destructive. The doc comments of `Link` and
  `Button` both start with the rule for choosing: going is `Link`, acting is
  `Button`, and the weight comes last.
- **What draws a link such as "Explore", the way into something?** Decided: a
  new component, `StartLink`, which takes the reader from a page that
  introduces something into the thing itself. It has the primary look and an arrow, and
  counts as the page's one primary look. `Link` keeps `variant="primary"`, with
  no arrow, for a main link such as "Go to checkout" that is partway through
  something.
- **Is the "Copied" note placed with `FloatingLayer`?** Decided on 10 December:
  yes. A press on the note then closes the hovercard beneath it, but the note has
  nothing to press and goes after a moment.
- **Does the Observatory work in Safari 18?** Decided on 10 December: no, it
  needs Safari 26 or later. `FloatingLayer` and `Tooltip` need CSS anchor
  positioning, which Safari 18 doesn't have, and so does Firefox before 147.

## Tasks

Each task ends in a review. A task that changes how a page looks is shown with
its pages before and after, in light and dark, with the demo backend's data. The
pages are the cluster view, a site's view with a failing handler, the
applications page, the links page and the page for an unknown place.

- [x] **Remove the link form of the tiles.**
      Commit: `63c2e59`.
  - Remove the `href` of `MetricTile`, `linkedCardClasses`, and the tiles' links
    in `OverviewLinks`. A handler's digest keeps its `href`, which makes its name
    a link, and not the whole digest.
  - Done: no tile can be a link, and the pages look as they did.
- [x] **Take `Card` for the tiles and digests.**
      Commit: `63c2e59`.
  - Replace the surface of `MetricTile`, `HandlerDigest` and the application's
    digest in `SiteView` with `Card`, with `tone` in place of `accent`. Keep the
    contents of the surfaces, and their `aria-label` and `aria-labelledby`. Pad
    the content, not the card.
  - Delete `accentClasses` and the tile's own `article`. Move the surface that
    the `Explorer` and the `SkyCanvas` draw to a module of their own.
  - Done: the three surfaces are `Card`s, and the pages look as they did.
- [x] **Take `Link`, and remove the global link rule.**
      Commit: `1e56705`.
  - Draw the list of `LinksPage` and "Go to the clusters" of `Message` with
    `Link`.
  - Delete the `a` rules from [web/index.css], and the `no-underline
    hover:no-underline` that only cancelled them.
  - Done: no `<a>` is left to the browser's or the page's default.
- [x] **Take `FloatingSurface` and the design system's corners.**
      Commit: `c190326`.
  - Draw the box of `Popover` and the note of `CopyButton` with
    `FloatingSurface`, and delete `popoverClasses`.
  - Delete `--radius-control` and `--radius-card`, and use `rounded-lg` and
    `rounded-xl`.
  - Done: the Observatory defines no floating box and no corner size of its own.
- [x] **Place the "Copied" note with `FloatingLayer`.**
      Commit: `299fedf`.
  - Delete the code of `CopyButton` that places the note.
  - Done: the note is above its button, and goes after a moment.
- [x] **Cite the design system in [docs/ui-design.md].**
      Commit: `9bde827`.
  - Replace the rules for focus, links, corners and the card's shadow with the
    name of the token or component that has them. Keep the rules that only the
    Observatory has, and its departures.
  - Done: no rule in the document repeats one of the design system's.
- [x] **Add the `tertiary` variant to `Button`.** Pull request: [design-system#21],
      merged.
  - A `tertiary` button is for an action such as "Add a gift note", which the
    reader can ignore without losing anything. It has no border until the
    pointer is over it, and then has the border of a `secondary` button.
  - Done: the pull request is merged and released.
- [x] **Give `Link` the looks of `Button`.** Pull request: [design-system#22],
      merged.
  - In a worktree of the design system, add an optional `variant` to `Link`,
    with `primary`, `secondary` and `tertiary` drawn as the looks of `Button`. A
    `Link` with a `variant` has no `role="button"`, and draws no arrow.
  - Rewrite the first paragraph of the doc comments of `Link` and `Button` to
    give the rule for choosing: going is `Link`, acting is `Button`, and
    `variant` is chosen last. Both say that a page has at most one primary look,
    counting both. Add a Storybook page, "Choosing between Button and Link",
    that gives the same order.
  - Show James the Storybook before opening the pull request.
  - Done: the pull request is merged and released.
- [x] **Add `StartLink` to the design system.** Pull request:
      [design-system#28], merged.
  - `StartLink` is a link, such as "Explore", that takes the reader from a page
    that introduces something into the thing itself. It is drawn as a `Link`
    with `variant="primary"`, with an arrow after its text.
  - Add the component. In the guide "Choosing between Button and Link", say when
    to use it, in place of the advice to add an arrow to a link by hand, and
    delete the story that does that.
  - Show James the Storybook before pushing it to the pull request.
  - Done: the pull request is merged and released.
- [x] **Take `StartLink` for "Explore".** Do this after the release.
      Commit: `beadeaa`.
  - Replace the hand-made `a` in `Survey.tsx`, with its classes, with
    `StartLink`. Update the package.
  - Show the survey before and after, in light and dark, and say how it differs
    from the look that "Explore" has now.
  - Done: "Explore" is a `StartLink`.
- [x] **Record the cutover in [Adopting the design system].**
      Commit: `9bde827`.
  - In its last task, replace the sentence that says `Card`, `Link` and
    `InlineLink` aren't taken yet with what the Observatory now takes. Tick the
    task when nothing under "For the design system" is left.
  - Done: the plan's account of the components taken matches the code.

<!-- references -->

[Adopting the design system]: 2026-12-01-design-system.md
[design-system#21]: https://github.com/dogmatiq/design-system/pull/21
[design-system#22]: https://github.com/dogmatiq/design-system/pull/22
[design-system#28]: https://github.com/dogmatiq/design-system/pull/28
[docs/ui-design.md]: ../ui-design.md
[web/index.css]: ../../web/index.css
