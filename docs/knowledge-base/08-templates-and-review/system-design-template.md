# System design case template

Use the first six prompts for a timed answer. Keep the review separate.

## Requirements

- Who uses the system and what are the main scenarios?
- Which features and quality targets matter most?
- What is explicitly excluded?

## Estimation

- Estimate active users, operations per day, read/write ratio and peak QPS.
- Use the [capacity template](back-of-envelope-template.md) to check storage, retention, bandwidth and cache size.

## Interfaces and data model

- Define core API inputs, outputs, success conditions and retry semantics.
- Identify authoritative entities, access patterns and indexes.

## High-level architecture

- Name each component's responsibility.
- Trace a complete write and read, marking asynchronous work.

## Deep dive

- Select the most consequential constraint. Compare alternatives and explain the chosen mechanism.
- Walk through a failure, including timeouts, retries, idempotency, degradation and recovery.
- Identify the metric, trace or alert that detects impact and the signal that confirms recovery.

## Trade-offs and extensions

- What does the design sacrifice? When would the alternative be better?
- What would fail first at ten times the traffic?

## Self-review

- Which follow-up would most challenge the design?
- Record one assumption, calculation or decision to improve in the [review log](review-log.md).
