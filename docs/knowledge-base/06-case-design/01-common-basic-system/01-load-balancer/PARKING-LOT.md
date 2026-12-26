# Load Balancer: Parking Lot

Questions that an interviewer may ask at the end.

**"Should a customer always come back to the same server?"** Better not. Keep the login and the cart in a shared store. Then every server can answer, and a broken one does not matter.

**"Connections that stay open for hours, as in a chat?"** Then a new server stays empty for a long time, because nobody moves there. Close old connections slowly, a few at a time.

**"Customers all over the world?"** DNS sends each of them to the nearest region. In each region there is a load balancer like this one.
