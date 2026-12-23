# Designing a ride dispatch system

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Geospatial Realtime Marketplace |
| Core invariants | Each driver and trip can have at most one active assignment. Accept only valid trip state transitions. |
| Quality attribute priority | Matching Latency → Availability → Safety / Privacy |
| Traffic / Data Shape | High-frequency location streams, regional supply and demand Hotspot, real-time matching, and Transactional Trip State |
| Failure strategy | Stale locations can be discarded; orders can be redispatched if matching fails; confirmed itineraries and billing events must be persisted |
| Security Boundaries | Real-time Location, Driver and Passenger Identity, Personal Security, Fraud and Location History Retention |
| Key Patterns | Geospatial Partitioning, Location Stream, Matching, Lease / Conditional Update, Trip State Machine, Push |

## Functional boundaries
- The basic version completes location reporting, taxi calling, driver matching, trip status, pricing and payment.
- Dynamic pricing, ride-sharing and complex dispatch optimization as evolving capabilities.

## Service targets and sizing assumptions

- Designed with 5,000,000 simultaneous online drivers, peak location updates of approximately 1,500,000 updates/s and 100,000 Ride Requests/s, and fault isolation and capacity by Region.
- Active drivers report locations every 3–5 seconds; 95% of locations available for dispatch are updated within 10 seconds, and stale or out-of-order locations are discarded according to the Event Time.
- 95% of normal area matching is completed within 10 seconds; timeout can expand the search range or redispatch the order.
- The same driver cannot accept two valid Trips at the same time; use Lease / Conditional Update for matching.
- Regional Ride Request API monthly availability target 99.99%; real-time location is only exposed to authorized parties and restricted retention; confirmed Trip and Fare Event meet RPO < 1 minute.

## End-to-end request flow

1. The driver app opens a session and periodically reports position, event time, sequence number and accuracy.
2. Authenticate devices, validate coordinates and speed, and rate-limit updates. Partition by region and cell. Expire stale positions from the spatial index.
3. The rider submits pickup, destination and a request ID. Persist the quoted price, service type and expiry as a snapshot.
4. Rank available nearby drivers by ETA, vehicle type and fairness. Issue time-limited offers.
5. On acceptance, atomically check the offer deadline and availability of both driver and trip. Record one assignment; duplicate accepts return its outcome and competing accepts fail.
6. Enforce valid trip transitions from arrival through pickup, travel and completion or cancellation. Restrict location and status updates to authorized participants.
7. Calculate the fare from the quote, actual distance and duration. Request payment asynchronously. A pending charge does not undo a completed trip.
8. On disconnection, timeout or cancellation, check the assignment before redispatch or compensation. Reconcile unresolved trips and escalate exceptions for manual review.

## Core topics

- Event Time, Sequence Number, TTL, out-of-order discard, backpressure and downsampling for Location Event.
- Geo Cell/Region partitioning, boundary expansion, spatial index, nearby search and hotspot cell splitting.
- ETA, Candidate Ranking, Batch / Sequential Offer, fairness, Lease, timeout and redispatch.
- Driver Availability and Trip Assignment’s atomic constraints, idempotent Accept and cross-Region Handoff.
- Trip State Machine, route offset, real-time push, disconnection Catch-up and Safety Event.
- Quote Snapshot, Dynamic Pricing, Fare Calculation, Payment Pending and Reconciliation.
- Regional fault isolation, supply and demand hotspots, location minimization, access auditing and retention periods.

## Essential data and ownership

| Data | Source of Truth / Role | Consistency Focus |
|---|---|---|
| Driver Session / Availability | Driver State Store | Online status with Lease; the same Driver cannot be bound to two valid Trips at the same time |
| Raw Location Event | Short-term Event Stream | Ordered by Driver / Session, carrying Event Time and Sequence Number |
| Latest Location / Geo Index | Expired Derived Store | TTL, version checked, updateable from location stream; does not count as confirmed trip fact |
| Ride Request / Dispatch Offer | Dispatch Store | Request Idempotency, Offer Deadline, Accept results are auditable |
| Trip | Trip Store | Valid state transitions; valid allocation of Driver and Rider is unique |
| Quote / Pricing Snapshot | Pricing / Trip Store | Record the rule version, validity period and price semantics confirmed by the user |
| Fare / Payment Reference | Billing Record | The fare can be recalculated from the trip record. The payment remains pending when the payment outcome is unknown. |
| Safety / Access Audit | Audit Store | Log sensitive location access, emergency events and controlled operations |

## Key trade-offs

- More frequent location updates improve ETA accuracy and keep matches current, but increase battery use, bandwidth, processing costs and privacy risks. Adapt the sampling rate to motion, whether the app is in the foreground or background, and the stage of the trip.
- Smaller Geo Cells reduce the number of single candidates, but increase boundary queries and hotspot tilt; adjacency expansion, hotspot cell splitting and Region Ownership need to be designed together.
- Broadcasting Offers to more Drivers at the same time can reduce Rider waiting time, but increase driver competition, cancellation rate and repeated Accept pressure; sequential or small batch Offers are more controllable but have higher latency.
- Enhancing consistent writing of global driver status is too expensive; limiting Assignment Authority to a single Home Region can use local conditional writing, and cross-region movement requires explicit Ownership Handoff.
- Older locations can keep dispatch running during a processing delay, but may yield inaccurate ETAs or unsafe matches. Exclude locations older than the freshness budget. If too few drivers remain, expand the search radius, refresh locations or stop dispatch.
- More complex global matching algorithms can improve overall efficiency, but increase the difficulty of calculating deadlines and interpretation; online order dispatch usually requires bounded candidate sets and approximate strategies that can be quickly recalculated.

## Interview questions

- How to deal with regional traffic peaks when large-scale events end?
- Two Dispatch Workers assign the same Driver to different Riders at the same time. Which write point prevents double allocation?
- A driver accepted an offer but the response timed out. How can redispatch avoid creating a second active trip?
- When Location Stream is delayed for 30 seconds, which functions are degraded, and when must dispatch be stopped?
- When the driver crosses Region boundaries and the original Region fails, how can Assignment Ownership be safely transferred?

## Design exercises in order

1. Location Contract, Ingestion, Partition, Latest Location and Geo Index;
2. Ride Request, Candidate Search, ETA, Ranking and Dispatch Round;
3. Lease, Conditional Update, Driver Ownership and Trip State Machine;
4. Realtime Push, Dynamic Pricing, Fare, Payment and Cancellation;
5. Hotspot, Fairness, Privacy, Safety, Regional Recovery and Reconciliation.
