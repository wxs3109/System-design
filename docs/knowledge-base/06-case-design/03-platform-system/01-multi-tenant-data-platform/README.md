# Multi-tenant data platform

Many companies use the same platform. In each one, people save reports and notebooks, let them run on large data, and share the results. Microsoft Fabric is a platform of this kind. Build one.

The user is a company, called a **tenant**. The hard question is always the same: how can thousands of companies share the same machines, and still each of them feels alone?

## The numbers

| | |
|---|---|
| Companies | 50,000 |
| Runs per day (a report is refreshed, a notebook is executed) | 20 million |
| The largest company | makes 10% of all the work |
| Data of one company seen by another one | never |

## First: three pages

Read [the main line](00-multi-tenant-platform-in-three-pages.md). For an interview, this is enough. Before that, take 15 minutes and answer on paper:

- Somebody from company A asks for a report of company B, with the right number of the report. Where is this stopped?
- One company starts 100,000 runs at 9:00. What do the others notice?
- A run writes a table with 50 files and breaks after file 30. What does a reader see?

## Then: only if you want to look something up

These pages describe the same platform in detail. You do not need to read them in order.

| Topic | Question |
|---|---|
| [Scenarios](01-system-design-mainline/01-scenarios-and-requirements.md), [object model](01-system-design-mainline/02-core-object-model.md), [usage](01-system-design-mainline/03-platform-usage-model-who-is-doing-what.md) | What exists, and who uses it? |
| [Item storage](01-system-design-mainline/04-what-exactly-is-stored-in-item.md), [infrastructure](01-system-design-mainline/05-infrastructure.md) | Where does everything lie? |
| [Tenant isolation](01-system-design-mainline/06-multi-tenancy-and-permission-isolation.md) | Who may see what? |
| [Workloads](01-system-design-mainline/07-workload-and-item.md), [from Item to Operation](01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md) | What is a run? |
| [Capacity](01-system-design-mainline/09-capacity-and-computing-units.md) | Who may run now? |
| [Data pipeline](01-system-design-mainline/10-end-to-end-data-pipeline.md), [recovery](01-system-design-mainline/11-reliability-deletion-and-recovery.md), [scaling](01-system-design-mainline/12-evolution-route-and-current-boundary.md) | How does it work from end to end? |

The seven domains: [access](02-business-domain-design/01-tenant-and-user-access-domain.md), [workspaces](02-business-domain-design/02-workspace-and-item-asset-fields.md), [connections](02-business-domain-design/03-connection-and-data-access-domain.md), [workloads](02-business-domain-design/04-workload-platform-domain.md), [scheduling](02-business-domain-design/05-operation-and-job-scheduling-domain.md), [capacity](02-business-domain-design/06-capacity-and-resource-governance-domain.md), [data](02-business-domain-design/07-data-and-query-plane-domain.md).

## The words in Microsoft Fabric

| Here | In Fabric |
|---|---|
| Tenant | The organization, with its Microsoft Entra tenant |
| Capacity | Fabric capacity, measured in capacity units (CU) |
| Workspace, item | The same words: lakehouse, notebook, report |
| Shared storage | OneLake |
