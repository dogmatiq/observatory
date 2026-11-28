<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://dogmatiq.io/res/img/dynamic/repo/observatory/banner/dark.svg">
  <img alt="Dogmatiq observatory" src="https://dogmatiq.io/res/img/dynamic/repo/observatory/banner/light.svg" height="44">
</picture>

See what your [Dogma] applications are doing.

[![Latest version](https://dogmatiq.io/res/img/dynamic/repo/observatory/badge/semver.svg)](https://github.com/dogmatiq/observatory/releases)
[![Build status](https://dogmatiq.io/res/img/dynamic/repo/observatory/badge/build.svg)](https://github.com/dogmatiq/observatory/actions/workflows/ci.yml)

</div>

> [!WARNING]
> This project is under development and has not been released.

The Observatory is a web application that shows what Dogma applications are
doing. Dogma engines connect to it and report on the applications they run.

See the [v1 plan] for the design.

## Running the Observatory

The `observatory` command serves the Observatory over plain HTTP, on the port
that the `HTTP_LISTEN_PORT` environment variable gives, which is 8080 unless you
give another. [ENVIRONMENT.md] describes its environment variables. Put a proxy
or load balancer that terminates TLS in front of it, so that browsers and
engines reach it over HTTPS, and that speaks HTTP/2 to browsers. Each open page
of the Observatory holds a connection for its live updates, and over HTTP/1.1 a
browser opens only six connections to one server, across all of its tabs.

- A browser opens the Observatory at its root address, `/`.
- An engine connects to it by opening a tunnel to `/-/tunnel`.

The Observatory doesn't yet check who opens a tunnel, so anything that can reach
it can report made-up data. Don't expose it where you don't trust everything
that can reach it.

<!-- references -->

[dogma]: https://github.com/dogmatiq/dogma
[environment.md]: ENVIRONMENT.md
[v1 plan]: docs/.plans/2026-11-14-observatory-v1.md
