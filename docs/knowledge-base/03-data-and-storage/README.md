# Data and storage

Stage 1 gave you numbers, and stage 2 told you what can go wrong. This stage decides **which data you keep, how you find it again, and where you put it**.

Work through the first five topics in order. After that, you can choose the topics that your case needs.

| Topic | Design question |
|---|---|
| [Data design process](00-data-design-process/README.md) | How do you get from a user's action to tables? |
| [Inventory and access patterns](01-data-inventory-source-of-truth-and-access-pattern/README.md) | Which data is the original, and how is it read? |
| [Data models, primary keys and schemas](02-data-model-primary-key-and-schema/README.md) | What is one record, and what makes it unique? |
| [Storage selection](03-storage-type-and-selection/README.md) | Which kind of store fits these reads and writes? |
| [Indexes and query paths](04-index-and-query-path/README.md) | How many rows does a query read to show one page? |
| [Sources of truth and derived views](05-source-of-truth-and-derived-view/README.md) | When is a second copy worth it? |
| [Large objects](06-large-object-and-object-storage/README.md) | Where do videos and photos go? |
| [Online and analytical data](07-online-data-and-analytical-data/README.md) | How do reports leave the shop alone? |
| [Multi-tenant data layout](08-multi-tenant-data-layout/README.md) | How do many companies share one system? |
| [Schema evolution and data lifecycle](09-schema-evolution-and-data-life-cycle/README.md) | How do you change a table that is in use? |
| [Specialized indexes](10-specialized-indexes/README.md) | What if an ordinary index is not enough? |

For practice, take one case, such as [News Feed](../06-case-design/02-specific-application-system/03-news-feed/README.md) or [Ticket booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md), and explain one write, one read and one deletion.
