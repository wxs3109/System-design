# News Feed production architecture diagrams

## Request flows

Open these pictures first when reading for the first time. Each picture has only one purpose:

1. [Publish a post](flows/01-post.drawio)
2. [Follow an author](flows/02-follow.drawio)
3. [Read a feed](flows/03-read-feed.drawio)
4. [Unfollow an author](flows/04-unfollow.drawio)

[View thumbnail table of contents and legends](flows/README.md)

## Complete architecture diagram

[Editable Draw.io overview](news-feed-large-architecture.drawio)

The file contains four pages:

1. Component overview;
2. Writing and asynchronous distribution;
3. Home page reading path;
4. Fault recovery and Reconciliation.

Color convention: blue represents synchronous service, purple represents asynchronous messages and workers, dark green represents fact database, light green represents derived index, orange represents cache, and gray represents observability.
