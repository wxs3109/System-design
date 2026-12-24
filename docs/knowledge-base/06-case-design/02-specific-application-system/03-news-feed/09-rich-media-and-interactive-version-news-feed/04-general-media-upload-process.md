# Media upload and delivery

## Why can’t it go through Post Service?

Images and videos are much larger than JSON requests. If the file goes to Post Service first:

- Application bandwidth and memory are occupied by large files;
- Instance scaling and upload connection binding;
- Upload retries will go through the business service again;
- Video upload times may exceed normal API timeouts.

So the control plane goes through Media Service, and the data plane goes directly to Object Storage.

## Three-stage process

### 1. Create Upload Session

```mermaid
flowchart LR
  n0["Client"]
  n1["Media Service"]
  n2["Media Metadata Store"]
  n0 --> n1 --> n2
```

Media Service verifies the file declaration, user quota and rate limit, creates `media_id` and upload session, and returns the pre-signed multipart upload URL.

### 2. Direct upload

The client uploads directly to a staging bucket in object storage. The signed URLs grant access only to the designated parts for a limited time.

The client uploads in parts, and only the missing part is retransmitted when it fails. Submit the checksum, part list, and `media_id` when completed.

### 3. Scanning and processing

```mermaid
flowchart LR
  n0["ObjectCreated"]
  n1["MediaEvents"]
  n2["Scan Worker"]
  n3["Image/Video Pipeline"]
  n0 --> n1 --> n2 --> n3
```

The server detects the actual media type, verifies size and checksum, performs malicious file scanning, content security detection and transcoding. Only Media that is `status = READY` and allowed by the audit policy can be bound to a Post.

## Referencing media in a post

Client call:

```json
{
  "text": "hello",
  "media_ids": ["m1", "m2"],
  "idempotency_key": "request-123"
}
```

Post Service must verify:

- Media belongs to the current user;
- Media is READY. A Post with media that is still processing is rejected, so a published Post never needs a processing placeholder;
- The type, quantity and combination comply with the rules;
- Media has not been bound to other Posts that do not allow reuse;
- moderation_state allows publishing.

Post, PostMedia and Post Outbox are committed in the same transaction. Object storage cannot participate in this database transaction, so the Media state machine and orphan cleanup are very important.

## Orphan object

Users may never post after uploading. The Cleanup Worker periodically deletes objects and variants that have exceeded their retention period and have no PostMedia references.

Do not hard delete immediately after the upload session has timed out: the client may be completing the last part. Cleanup requires a grace period and is subject to the reference status of the Metadata Store.

## Download path

The Feed API returns variant metadata, not the bytes.

```mermaid
flowchart LR
    C["Client"] --> D["CDN"]
    D -->|Cache miss| O["Media origin"]
    O --> S["Object storage"]
```

Public media uses URLs that are unguessable and versionable. Protected content uses short-lived signed URLs, signed cookies, or CDN Edge Authorization.

[Back to the version guide](README.md)
