# Rate Limiter: Parking Lot

Questions that an interviewer may ask at the end. A short answer is enough.

**"What if a customer uses two regions?"** Each region has its own buckets, so the customer can get twice the limit. For most APIs, this is fine. Or give each region a part, for example 60 and 40. With one exact bucket for both, one of the regions must send each question to the other one, and that is slow.

**"Can it be faster, without asking Redis each time?"** A gateway can take 10 tokens at once and give them out by itself. This saves nine of ten questions. The price: tokens can lie unused in one gateway while another one refuses.

**"There is a limit per customer and per user. Can the first take a token, and the second say no?"** Yes. Then one token is lost, and usually nobody cares. If it matters, put both buckets on the same server and check them in one script.

**"Can we use it for the bill?"** No. The buckets can be lost, and during an outage nobody counts. Write each request to a log and count there.
