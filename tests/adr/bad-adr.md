# ADR: Session Storage Migration

Status: Proposed

## Executive Summary

We are moving session storage to Redis. Set `SESSION_STORE_REDIS_URL` and `AUTH_SESSION_BACKEND=redis` on the auth service before rollout. As of November 2025 this is the top platform priority (AUTH-412), and Option C is the only option that scales. The change is seamlessly invisible to users and makes revocation instant, enabling faster incident response and a smaller blast radius.

## Current Architecture Overview

Right now we use signed cookies. Cookies expire after 30 minutes and the current signer can already revoke a single device, so the migration is mostly a performance change. The prototype has already been deployed to staging and works. The team confirmed the approach during the review. A copy of the current signer is below:

```text
signSession(payload) -> cookie
```

The flow is simple: cookie |-> signature check |-> Redis lookup. This is not a breaking change for clients, so there is zero user-visible impact.

## The Problem Today

Cookies are hard to revoke. Support has to rotate the signing key when a device is lost, which logs everyone out. Session replay debugging is still impossible, and the cookie adds bytes to every request. See [the proposed design](#proposed-design) for the fix. Session replay work is tracked in S07.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant B as Browser
    participant CDN as CDN
    participant AUTH as AuthSvc
    participant SESS as SESS
    participant PG as PG
    participant RDS as RDS

    U->>B: click
    B->>CDN: GET /page
    CDN->>AUTH: verify cookie
    AUTH->>SESS: lookup
    SESS->>PG: read
    PG-->>SESS: row
    SESS-->>AUTH: session
    AUTH-->>CDN: ok
    CDN-->>B: page
    B-->>U: render
```

## Proposed Architecture And Rollout

1. Provision Redis.
2. Point the auth service at it.
3. Delete cookies on sign-out.

We will monitor dashboards during rollout. Continuous monitoring of Redis dashboards will prevent incidents. Section 3 covers the rollout in more detail.

The migration moves signed cookies $\rightarrow$ Redis sessions without changing the client contract. The data shapes are compatible, so no client work is needed.

## Risks

- Redis could go down.
- The team should keep an eye on latency.

## Decision

Go with Option C.
