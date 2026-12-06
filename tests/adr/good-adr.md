# ADR: Keep customer sessions in Redis

## Summary

Customers stay signed in through a session the server can end. Today the session lives entirely in the customer's browser, so support cannot close one stolen session without signing out every customer at once. This document proposes to keep session data on the server and give the browser only a random identifier. Signing out then deletes that identifier, and one stolen session can be closed while everyone else stays signed in.

## What exists today

The server packs the session contents into a cookie, signs the cookie, and reads it back on each request without a lookup:

```text
browser: cookie = base64(customer_id, cart, store_id) + signature
server:  verify(signature) -> read payload
```

That sketch is illustrative: it shows the shape of the current code, not a quote from a repository.

Browsers cap cookie size. [RFC 6265 section 6.1](https://www.rfc-editor.org/rfc/rfc6265#section-6.1) requires a user agent to accept at least 4096 bytes per cookie, and the payload plus its signature has to fit inside that limit.

The limitation that motivates the change is revocation. The server keeps no record of the sessions it issued, so a session stays valid until its signature expires. Ending one session means rotating the signing key, which invalidates every session at once. Without that rotation, a stolen cookie works until it expires and support has no way to stop it.

## Proposed change

The server generates a random identifier for each new session and writes the session data to Redis under that identifier. The cookie carries only the identifier and a signature over it. Each authenticated request reads the session from Redis by identifier. Signing out deletes the Redis entry, so the next request that presents the stale cookie finds no session and returns the sign-in page.

## Alternatives considered and not chosen

| Option | Description | Why it was not chosen |
| A | Keep signed cookies and rotate the signing key per device | The server keeps no list of devices, so a rotation cannot target one session. Every rotation signs out everybody. |
| B | Store sessions in the primary PostgreSQL database | Every authenticated request would read and refresh a row in the database that already takes order writes at checkout. Session traffic would land at the busiest moment. |
| C | Store sessions in Redis under an opaque identifier | Chosen. See the decision below. |

## Consequences and trade-offs

- Every authenticated request gains one Redis read. A request that was served from the cookie alone now contacts another service.
- Session data no longer has to fit in a cookie, so the cart and the last visited pages can live with the session.
- Signing out affects one session instead of all of them.
- Redis becomes part of the sign-in path: a request without a reachable Redis cannot authenticate.

## Risks

| Risk | Consequence | Mitigation |
| Redis unreachable | Every authenticated request fails and new sign-ins fail. The current design keeps serving through a Redis outage because it never contacts Redis. | No mitigation is proposed. The dependency is accepted. |
| Redis restart during an upgrade | Sessions are lost and customers sign in again. | Persistence is configured on the managed instance; the durability setting is still undecided. |

## Dependencies

- A managed Redis instance in the same region as the application servers. That deployment does not exist yet.
- The authentication service owns the Redis keyspace. No other service writes session keys.
- During rollout, the reader of the cookie must accept the old signed-payload format until those cookies expire.

## Decision

Adopt option C. Authentication reads the session from Redis by the identifier in the cookie, and signing out deletes that identifier.

### How a request is authenticated today

```mermaid
flowchart TB
    A["1. Browser sends the signed cookie"] --> B["2. App verifies the signature"]
    B --> C["3. App reads the session from the cookie payload"]
    C --> D["4. App returns the page"]
```

### How a request is authenticated after the change

```mermaid
flowchart TB
    A["1. Browser sends the identifier cookie"] --> B["2. App verifies the signature"]
    B --> C["3. App reads the session from Redis by identifier"]
    C --> D{"Session found?"}
    D -->|"yes"| E["4. App returns the page"]
    D -->|"no"| F["5. App returns the sign-in page"]
```
