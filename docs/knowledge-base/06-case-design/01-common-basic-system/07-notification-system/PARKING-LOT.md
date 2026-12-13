# Notification System: Parking Lot

Not required to complete this case. Reopen only with a real signal.

## 1. Multi-region active-active

Reopen when: a regional outage must not stop `critical` delivery, or data residency requires in-region processing.
Questions: where is a request accepted; how preference changes replicate (60 s across regions?); how dedup works when a request may be accepted twice in two regions.

## 2. Full in-app inbox

Reopen when: the product needs read state, threads and cross-device sync. This becomes a per-user feed store, closer to the news feed case than to delivery.

## 3. Campaign product

Reopen when: marketers author campaigns, A/B test and target segments here. Audience building and experimentation are separate systems.

## 4. Send-time optimization and ranking

Reopen when: engagement goals justify per-user models choosing channel and time. It changes scheduling, not delivery invariants.

## 5. Own SMTP and carrier connectivity

Reopen when: provider cost or deliverability requires it. Brings IP reputation, warm-up, DKIM/SPF/DMARC operations and carrier contracts.

## 6. Reopening rules

Enter the main line only if the topic changes architecture, invariants, dominant capacity, failure semantics or the caller contract, and has its own completion criteria.
