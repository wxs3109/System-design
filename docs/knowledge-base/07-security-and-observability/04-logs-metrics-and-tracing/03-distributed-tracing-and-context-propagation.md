# Traces: where is the time?

Mia presses "Order", and it takes 9 seconds. Behind this button, 6 services are working. Each one says: "It is not me."

## The way of one request

A **trace** shows it as a picture. Each line is a piece of work, called a **span**:

```text
order b8e4                       0 s                              9.3 s
gateway                          ├────────────────────────────────┤
  order service                  ├────────────────────────────────┤
    check address                ├┤ 0.05 s
    calculate price               ├┤ 0.08 s
    payment service                ├──────────────────────────────┤ 9.1 s
      wait for a connection        ├─────────────────────────────┤  9.0 s
      ask the bank                                                ├┤ 0.1 s
```

One look is enough. The bank is quick, and the payment service itself waits for a connection for 9 seconds.

You also see other things in such a picture. Address and price are made one *after* the other. They do not need each other, so they could run at the same time. Or you see 40 small, equal lines below each other: the program asks the database once for each pizza, and not once for all.

So a trace shows **where** the time goes. It does not say why. For that, you go to the logs, with the same number.

## How the number gets along

It works only if each service passes the number on. It is in a line of the request:

```text
traceparent: 00-<number of the trace>-<number of the calling span>-01
```

Each service reads it, begins its own span, writes down "my parent is …", and puts its *own* number in when it calls the next one. This is how the tree in the picture is made. There is a standard for it, and ready libraries (OpenTelemetry) do it for the usual web frameworks and databases.

It typically breaks in one place: **the queue**. The order service puts "tell the kitchen" into a queue and is finished. Two minutes later, another program takes it. If the number is not *in the message*, the trace ends at the queue, and nobody knows to whom the work of the kitchen belongs. So put it into the message, too.

## Which traces do you keep?

Not all of them, there are too many. But which ones?

**Decide at the beginning:** 1 of 100, chosen by chance. This is simple and cheap. But at the beginning, nobody knows which one will be slow. Only 1 of 1,000 orders fails, so you will have thrown away 99 of 100 of the interesting ones.

**Decide at the end:** collect all pieces for half a minute, and then look: was there an error, or did it take more than 2 seconds? Keep it. All others: 1 of 100. This gives you exactly what you want. The price is a system that holds all pieces for half a minute, and all pieces of one trace have to come to the same machine.

Begin with the first one. Take the second one when you notice that the traces you need are missing.
