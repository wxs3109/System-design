# Maps and navigation

Ana wants to drive from Hamburg to Munich. The app shows the map and the quickest way, and it knows about the traffic jam near Hanover. This is one page about the hard part. You do not need to practice this case.

**The map itself** is easy. It is cut into small square pictures for each zoom level. They are made in advance and lie in a [CDN](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).

## The quickest way through 100 million crossings

A map is a graph: each crossing is a point, and each road is a line with a time in seconds. The well-known algorithm of Dijkstra finds the shortest way. It begins in Hamburg and looks in all directions, in circles that get larger and larger. Before it reaches Munich, it has looked at nearly every small street of the country. This takes many seconds.

People do it differently. You drive to the motorway, stay on it for a long time, and leave it near the end. In between, small streets do not interest you.

So calculate **in advance**. Cut the map into areas, for example 10,000 of them. For each area, calculate the quickest way from each of its *entries* to each of its *exits*, and save it. Now Hamburg → Munich is:

1. from the house to the exits of the first area: a small search,
2. from area to area: a search over the saved ways only,
3. from the entry of the last area to the house: a small search again.

This looks at some thousand points and not at 100 million. It takes some milliseconds.

## The traffic jam

The telephones of the drivers send where they are. From this, we calculate how fast the traffic is on each road, every minute.

If there is a jam near Hanover, the time of some roads changes. Then only the saved ways of **this one area** must be calculated again. The other 9,999 stay. This is the second reason for the areas.

While Ana is driving, the app asks again every few minutes. It offers another way only if this saves a good amount of time. Otherwise it would change its mind all the time.

**What to remember:** cut the map into areas and calculate the ways through each area in advance.
