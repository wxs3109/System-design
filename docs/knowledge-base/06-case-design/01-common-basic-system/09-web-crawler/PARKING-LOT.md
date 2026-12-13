# Web Crawler: Parking Lot

## 1. JavaScript rendering tier

Reopen when: important content is missing from raw HTML. Headless browsers cost 10–100× CPU per page; needs its own queue, budget and resource-blocking rules.

## 2. Multi-data-center crawling

Reopen when: bandwidth or latency to distant hosts dominates. Assign hosts to the nearest data center; politeness must remain single-owner per host.

## 3. Index building and ranking

Belongs to [Search and Autocomplete](../../02-specific-application-system/11-search-and-autocomplete/README.md).

## 4. Full content versioning (archive)

Reopen when: every version must be retained. Storage and WARC formats dominate.

## 5. Site agreements and owner controls

Reopen when: site owners request custom rates or verification. Needs a policy service and verification of ownership.

## 6. Reopening rules

Only if the topic changes architecture, invariants, capacity, failure semantics or contracts, with its own completion criteria.
