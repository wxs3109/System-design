# Platforms

A platform is used by *many teams or companies*, and each one runs its own things on it. Fabric, Kubernetes and AWS Lambda are examples. You do not know in advance what they will run. So the question is: how can they share the same machines, without disturbing or seeing each other?

| Case | | The question |
|---|---|---|
| [Multi-tenant data platform](01-multi-tenant-data-platform/README.md) | Three pages | Thousands of companies on the same machines |
| [Control platform](02-declarative-control-platform/README.md) | One page, only for reading | You say what you want, and the platform keeps it that way |
| [Serverless platform](03-serverless-developer-platform/README.md) | One page, only for reading | Your code runs only when somebody calls it |

Look at the platform cases last. They use nearly everything from the others: the [job scheduler](../01-common-basic-system/06-job-scheduler/README.md), the [rate limiter](../01-common-basic-system/04-rate-limiter/README.md) and the [object storage](../01-common-basic-system/05-object-storage/README.md).
