# Proximity Service: Parking Lot

Not required to finish the case. Reopen a topic only when its condition holds.

## 1. Relevance and personalized ranking

Reopen when: distance alone is not the sort order (ratings, open now, personalization, ads). Proximity becomes candidate generation for a ranking service; see [Recommendation System](../15-recommendation-system/).

## 2. Polygon queries and geofencing

Reopen when: delivery zones, neighborhoods or fences are core. Needs region coverings (S2/H3) and point-in-polygon tests, or an R-tree.

## 3. Travel time instead of straight-line distance

Reopen when: "near" means "reachable in 10 minutes". Needs road graph and ETA service; see [Maps & Navigation](../06-maps-navigation/).

## 4. Location privacy for moving users

Reopen when: users share location with friends. Needs consent, precision reduction, visibility lists, retention limits and audit.

## 5. Multi-region writes for business data

Reopen when: edits must be accepted locally in several regions with conflict handling. Today edits are rare and go to one primary.

## Reopening rule

A topic enters the main line only if it changes the architecture, an invariant, dominant capacity or failure semantics, and you can name what breaks without it.
