# Adopting the design system

## Context

[`@dogmatiq/design-system`] is the npm package of Dogmatiq's design system — the
rules, tokens and components that its web interfaces share. It's built in the
[design-system repository]. Version 0.1.0 holds the tokens, a theme for Tailwind
CSS and the fonts. It has no components yet. The design system also has
component notes, a document that says how each shared component looks, which
isn't in that repository yet.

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
| `Logo.tsx`, `TitleBar.tsx` | The wordmark, the bar, and the lockup, which sets the wordmark and the product's name side by side | The trail, the search, the page's links and the flag for stopped updates, which a page passes in |
| `ThemeToggle.tsx`, `lib/theme.ts`, the script in `index.html` | The control, and applying the choice before the page is drawn | Nothing |
| `Icon.tsx` | The icons of Dogma's concepts, the application icon, and general ones such as copy and check | Icons such as workload, node and pin |
| `MetricTile.tsx`, `HandlerDigest.tsx`, `SiteView.tsx`, `InfoCard.tsx` | The surface of a card | What's on it |
| `ErrorBoundary.tsx` | How a notice of a failure looks | Catching the failure |
| Buttons and links | Those of a kind that the design system has | The rest, such as small buttons |
| `Popover.tsx`, `Tooltip.tsx`, `lib/topLayer.ts` | `FloatingSurface`, `FloatingContent`, `FloatingInterestTrigger`, `Tooltip` and `TruncatedText`, which James agreed on 1 December to propose together | Nothing |

### Needed only by the Observatory so far

- `Hovercard.tsx`, a card about one thing that opens as a tooltip does. James
  decided on 1 December to keep it apart from `Tooltip`, and to draw both above a
  modal dialog. Whether it's proposed with the floating components is James's to
  decide.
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

- [ ] **Take the theme from the package.**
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
  - pnpm adds an exception to a new `pnpm-workspace.yaml` for a version that is
    less than a day old. From 08:13 AEST on 2 December 2026, 0.1.0 needs none.
    Don't commit one.
  - Show the pages before and after.
  - Ask to close [observatory#4] and [observatory#7].
  - Done: `make precommit` passes, and the pages look different in only two
    ways. The search box's placeholder has a contrast of 5.27:1 in light, up
    from 3.37:1, and italic text uses the italic font instead of slanted upright
    letters.
- [ ] **Cite the design system's rules instead of repeating them.** Waits until
  the component notes are in the design-system repository.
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
- [ ] **Propose the floating components.**
  - Show each on a prototype page, saying what it is and what it isn't, and
    settle its open questions one at a time.
  - Open one pull request in the design system, with a commit for each component,
    its component notes and its stories.
  - Done: the pull request is open.
- [ ] **Take each component from the package as it's released,** with a review
  for each release that adds any.
  - Replace the Observatory's own, delete it and its tests, and change in the
    design system whatever doesn't fit.
  - A component brings its own look, such as 8 pixel corners on a button, where
    the Observatory's controls have 7. Show the pages before and after. Whether
    the Observatory's other controls follow is James's to decide.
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
[web/index.css]: ../../web/index.css
