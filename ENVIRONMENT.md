# Environment Variables

This document describes the environment variables used by `observatory`.

| Name                 | Usage              | Description                             |
| -------------------- | ------------------ | --------------------------------------- |
| [`HTTP_LISTEN_PORT`] | defaults to `8080` | the port to listen on for HTTP requests |

> [!TIP]
> If an environment variable is set to an empty value, `observatory` behaves as
> if that variable is left undefined.

## `HTTP_LISTEN_PORT`

> the port to listen on for HTTP requests

The `HTTP_LISTEN_PORT` variable **MAY** be left undefined, in which case the
default value of `8080` is used. Otherwise, the value **MUST** be a valid
network port.

```bash
export HTTP_LISTEN_PORT=8080  # (default)
export HTTP_LISTEN_PORT=8000  # (non-normative) a port commonly used for private web servers
export HTTP_LISTEN_PORT=https # (non-normative) the IANA service name that maps to port 443
```

<details>
<summary>Network port syntax</summary>

Ports may be specified as a numeric value no greater than `65535`.
Alternatively, a service name can be used. Service names are resolved against
the system's service database, typically located in the `/etc/service` file on
UNIX-like systems. Standard service names are published by IANA.

</details>

---

> [!NOTE]
> This document only describes environment variables declared using [Ferrite].
> `observatory` may consume other undocumented environment variables.

> [!IMPORTANT]
> Some of the example values given in this document are **non-normative**.
> Although these values are syntactically valid, they may not be meaningful to
> `observatory`.

<!-- references -->

[ferrite]: https://github.com/dogmatiq/ferrite
[`http_listen_port`]: #http_listen_port
