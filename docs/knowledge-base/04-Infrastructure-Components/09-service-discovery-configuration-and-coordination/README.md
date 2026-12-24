# Service Discovery, Configuration, and Coordination

Service instances come and go, runtime configuration changes, and small amounts of control state require coordination among processes. Service registries, configuration stores, and coordination stores provide external contracts for these problems, but they are neither business databases nor task queues.

This article discusses application-visible capabilities such as registration, reads, watches, compare-and-set, and leases. For the correctness principles behind consensus, distributed locks, and leases, see [Core Concepts](../../02-core-concepts/README.md). A lease is temporary ownership with an expiration that must be renewed.

## Discovery, configuration and coordination compared

| Capability | Question it answers | Typical data |
|---|---|---|
| Service discovery | Which addresses are currently available for a logical service? | Service-to-endpoint lists |
| Dynamic configuration | Which configuration version should be used now? | Flags, thresholds, and routing rules |
| Coordination | Who temporarily has control, and is the version still valid? | Lease, leader, epoch, and CAS values |

One product may provide all three, but the application must distinguish their semantics. Putting service addresses, orders, and large files into one coordination store makes capacity and failure responsibility unmanageable.

## Black-Box Contract of Service Discovery

A typical process registers an instance endpoint, lets callers or proxies query healthy endpoints, and removes an endpoint after the instance exits or its lease expires.

The design must verify:

- whether the instance, deployment platform, or control plane performs registration;
- which address, port, protocol, region, and version fields an endpoint contains;
- whether health comes from process liveness, readiness, or an external probe;
- whether callers poll, watch, or use a local proxy that maintains the address table;
- how soon a new instance becomes visible and the latest time a failed instance is removed;
- whether the last address table can be used while the registry is unavailable.

“Registered” does not mean “able to process requests correctly.” Readiness should mean that the instance has everything needed to accept traffic.

## Black-Box Contract of a Configuration Service

A configuration service commonly provides reads by key or namespace, versions, and watch or polling updates. The application must define:

- configuration schema, types, defaults, and ownership;
- which settings can update live and which require a restart;
- propagation time from publication to use by instances;
- whether multiple fields must switch atomically as one version;
- how invalid values are rejected before publication;
- how a failed new configuration rolls back to the previous version;
- whether to use the last known value or stop serving when the control plane is unavailable.

Dynamic configuration does not mean “the change takes effect everywhere simultaneously.” Old and new versions may coexist during propagation, and the business must decide whether that is allowed.

Passwords, keys, and certificates should use dedicated secret- or key-management capabilities. The ability of a regular configuration service to store strings does not make it a suitable secret store.

## What a Coordination Store Provides

| Capability | Application use | Scope that must be verified |
|---|---|---|
| Compare-and-set | Update only if the version has not changed | Compared object, atomic scope, and failure result |
| Lease / session | Temporary ownership expires with the session | Expiration determination, renewal, and maximum staleness |
| Watch | Subscribe to changes for a key or prefix | Starting version, reconnection recovery, and history retention |
| Revision / version | Determine the version of observed data | Whether versioning is global, per key, or within a transaction |
| Ephemeral entry | Remove a temporary node after its session ends | Deletion timing and reconnection semantics |

These capabilities help with leader election, membership, and control-plane coordination, but the application must still handle unknown timeout outcomes, client pauses, and an old lease holder that continues running after expiration. Protecting external resources usually also requires a fencing token. See [locks, leases and fencing](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md).

## Suitable and Unsuitable Data

Suitable data includes:

- service endpoints and health metadata;
- small, infrequently changed runtime configuration;
- control state such as leader, epoch, and assignment;
- small lease and membership records.

Unsuitable data includes:

- large volumes of business entities or large objects;
- high-frequency telemetry, logs, and user events;
- unbounded task queues;
- large configuration and model files;
- all business data migrated merely because strong consistency is needed.

Coordination systems are usually optimized for small control state. Object size, total key count, write QPS, and watch fan-out should all be bounded.

## Recovering missed watch notifications

A client may disconnect, fall behind, or restart, and a server may compact old history. A watch requires answers to:

1. Which revision does the initial read return?
2. How are changes after that revision subscribed to?
3. Can the client resume from the last revision after disconnecting?
4. How does it perform a new full read after history is unavailable?
5. Are duplicate or coalesced notifications allowed?
6. Does it revalidate the current value after an event arrives?

A watch tells the application that “something may have changed”; it does not replace validation of business state.

## Sizing and protecting the control plane

| Dimension | What to examine |
|---|---|
| Namespace | Isolation among environments, regions, tenants, and services |
| Lease TTL | Endpoint-removal speed and false-expiration risk |
| Watch count | Long-lived connections, broadcast amplification, and slow clients |
| Object size | Control records should remain small and bounded |
| Write rate | Whether frequent heartbeats or configuration churn overwhelm the control plane |
| History retention | Catch-up window after a watch disconnects |
| Identity permissions | Who can read or write which prefixes and configurations |
| Backup and recovery | Revisions, leases, and client behavior after recovery |

Specific limits must be taken from the selected product and deployment mode; they cannot be inferred as universal numbers from the underlying consensus protocol.

## Control-plane failures, recovery and safe ownership

A cached endpoint can keep traffic moving during an outage. A cached lease cannot establish that a process still owns a resource. Decide separately which stale information is safe to use.

### Registry or Configuration Service Unavailable

A data plane can often keep operating temporarily with the last known endpoints or configuration, but cannot promptly discover scaling changes or new configuration. Set a limit on stale state.

### Network Flapping or a Client Pause

A lease may expire while its former holder still believes it has ownership. External writes must validate the current epoch or fencing token, not merely a local Boolean.

### Watch Backlog

The client observes changes late, or must list all state again after old history is compacted. Monitoring should include revision lag, reconnections, and full-sync count.

### Incorrect Configuration Published

The system may degrade broadly and simultaneously. It needs schema validation, canaries, pinned versions, rapid rollback, and change auditing.

## Evaluating a feature flag

A feature flag is a configuration value that decides whether new code runs for a given user. You can turn it on for a few users and switch it off again without a new release. The configuration service delivers the rules; this section shows how a program turns them into one answer.

A bakery's ordering site adds gift wrapping behind the flag `gift-wrap`.

### Check the rules in a fixed order

The first rule that matches decides:

1. **Kill switch.** If it is on, everyone gets "off". It comes first so that nothing else can keep a broken feature running.
2. **Individual override.** Named users get a fixed value, for example a tester.
3. **Segment rule.** Users with a shared property, such as country, tenant or app version.
4. **Percentage.** A stable share of the remaining users.
5. **Default.** The value when nothing matched, normally the old behaviour.

### A percentage that stays stable

Choosing at random on every request would make the button appear and disappear. Calculate a bucket instead:

```text
bucket = hash(flag key + ":" + user ID) mod 10,000      // 0 to 9,999
on if bucket < percentage × 100                         // 10% means bucket < 1,000
```

The same user and flag always give the same bucket, so no assignment needs to be stored. Every service must use the same hash function and the same text format.

Suppose version 41 of the rules has the kill switch off, user `u-9` set to "on", a segment rule "country is Canada: on", 10%, and default "off". These buckets use the first eight hex digits of SHA-256:

| User | Country | Bucket | At 10% | At 20% | Deciding rule |
|---|---|---|---|---|---|
| `u-9` | France | 2,611 | On | On | Individual override |
| `u-24` | Canada | 7,513 | On | On | Segment |
| `u-13` | France | 716 | On | On | Percentage |
| `u-14` | France | 1,016 | Off | On | Default, then percentage |
| `u-5` | France | 3,690 | Off | Off | Default |

Raising 10% to 20% moves the limit from 1,000 to 2,000. It adds `u-14` and removes nobody. If the kill switch is turned on, all five users get "off".

The flag key makes flags independent. For `fast-checkout`, `u-13` has bucket 5,628 and is off at 10%. With the user ID alone, the same 10% of users would receive every unfinished feature. With the key included, only about 10% × 10% = 1% of users get both.

Use an ID that fits the feature. If a whole team must see the same screen, hash the team ID. An anonymous visitor ID may change after sign-in, and so may the answer. To split users into A and B groups for an experiment, give each group its own bucket range.

### Evaluate locally

A network call for every check would add delay and another way to fail. Each server therefore downloads the complete rule set, validates it, and replaces the old version in memory as one unit. A request reads one version from start to finish.

The cost is delay. If servers check for new rules every 20 s and open pages ask again every 30 s, a kill switch can take up to about 50 s plus request time to reach every page. Choose the intervals from how fast an emergency stop must work.

### When no rules have loaded

Prefer the current rules, then the last valid rules saved locally, then the default written in the code. The code default must be safe, because it is what users get when everything else fails.

A browser follows the same idea. It waits for the answers only for a short fixed time, then starts with its last saved answers or the defaults. The flag service must not be able to stop the page from opening. Values that arrive later can wait for the next visit, so that the screen does not change while someone is using it. An emergency "off" is the exception.

### Send answers to browsers, not rules

Rules can reveal customer names, tester IDs and unreleased features, and anyone can read what a browser receives. Evaluate on the server and send only the result:

```json
{ "version": 41, "flags": { "gift-wrap": true } }
```

This response depends on the user, so a CDN must not share it between users. The user can also change values in their own browser. Hiding a button is therefore not permission control: the server must still check every protected action. ### Let developers override a value

A developer may want to try a flag without changing the rules for anyone. Use one fixed order in the browser, where a later source wins:

1. the default in the code;
2. the server's answer;
3. a URL parameter such as `?gift-wrap=1`, which affects only this visit;
4. a value saved in this browser, read only when the developer has switched on "keep my overrides".

The last step needs its own switch because a forgotten saved value makes the page differ from what users see. Show a visible mark while an override is active, and allow overrides only for internal users or debugging.

### Record the version, then remove the flag

Record the flag key, value, deciding rule and rule version when the feature is used. You can then explain what one user saw and compare error rates for "on" and "off".

Give each flag an owner and an end date. At 100%, delete the old code path and the flag, because every remaining flag adds combinations to test. Do not use flags for secrets or permissions.

## Comparing discovery and coordination services

| Product or platform | Common role | Verify first |
|---|---|---|
| etcd | Control-plane key-value store, watch, and lease | Object scale, revisions, and operational responsibility |
| ZooKeeper | Membership, leader election, and coordination | Sessions, ephemeral nodes, and watch semantics |
| Consul | Service discovery, health checks, and key-value data | Catalog, DNS/API, multiregion behavior, and ACLs |
| Kubernetes API | Services, endpoints, and configuration objects | Watches, objects, permissions, and control-plane boundaries |
| Cloud configuration service | Dynamic configuration and feature flags | Push, versions, canaries, quotas, and cost |

They are not interchangeable. Select from the required contract, existing platform, and team responsibilities.

## How workers and resources fence stale schedulers

Multiple [job scheduler](../../06-case-design/01-common-basic-system/06-job-scheduler/README.md) instances need to decide which one owns a partition. A coordination store can hold the assignment, owner, lease, and epoch. A worker validates the epoch when receiving a task and rejects commands from a stale scheduler. The protected resource must also reject stale writes from tasks already in flight.

The coordination store records ownership, not the entire payload or proof of completion. See [long-running task submission and execution](../../05-general-design-patterns/04-long-running-task-submission-and-execution/README.md).

## Remaining Application Responsibilities

- Define configuration schemas, defaults, and version-coexistence rules.
- Distinguish liveness, readiness, and business health.
- Design data-plane behavior for stale or unavailable control-plane data.
- Handle watch reconnection, full synchronization, and duplicate notifications.
- Use an epoch or fencing token for external side effects.
- Restrict write permissions and audit changes.
- Do not expand the coordination system into a database, queue, or file store.

## Checklist

- [ ] Separated service discovery, dynamic configuration, and coordination use cases.
- [ ] Defined upper bounds for propagation of new values and removal of failed endpoints.
- [ ] Designed watch versioning, resumption after disconnection, and full resynchronization.
- [ ] Prevented an old holder from damaging external resources after its lease expires.
- [ ] Bounded key count, object size, write rate, and watch count.
- [ ] Defined data-plane behavior while the control plane is unavailable.
- [ ] Kept secrets in an appropriate dedicated store.
- [ ] Gave feature flags a fixed rule order, stable percentages, and safe defaults.
- [ ] Verified that the protected resource enforces fencing.

[Back to this chapter's contents](../README.md)
