# Logs, Metrics and Tracing

It is Friday, 19:20. A pizza service gets calls: "I cannot order!" Something is wrong. But how many people have this problem? Where is it? And why?

These are three different questions, and there are three tools for them:

| Question | Tool | Example |
|---|---|---|
| Is something wrong, and how much? | **Metrics**: numbers over time | 8% of the orders fail since 19:12 |
| Where is it? | **Traces**: the way of one request | The payment service needs 9 seconds |
| Why? | **Logs**: what a program wrote down | "No free connection to the database" |

1. [Metrics](01-signals-what-logs-metrics-and-traces-answer.md): what to measure for each service.
2. [Logs](02-structured-logs-correlation-and-sampling.md): how to find the one line among millions.
3. [Traces](03-distributed-tracing-and-context-propagation.md): follow one request through ten services.
4. [Numbers from the browser, and your turn](04-telemetry-pipeline-case-study-and-checklist.md)
