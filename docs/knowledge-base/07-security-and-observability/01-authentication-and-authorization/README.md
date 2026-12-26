# Authentication and Authorization

Mia keeps her photos on a website. Two questions come up with every request:

- **Who are you?** This is *authentication*. Mia shows her password once, and then the site has to recognize her again on each click.
- **May you do this?** This is *authorization*. Mia is logged in, but that does not mean that she may see Ben's photos.

The second question is forgotten more often, and most data leaks between customers come from it.

1. [Sessions and tokens](01-identities-sessions-and-tokens.md): how the site recognizes Mia, and how to log her out.
2. [Letting another app in](02-oauth2-openid-connect-and-pkce.md): a print shop wants her photos, but must not get her password.
3. [Services among themselves](03-service-to-service-identity-and-mtls.md): how one program knows which program is calling.
4. [Who may do what](04-authorization-models-tenant-isolation-and-audit.md): owners, roles, companies, and a record of it.
5. [Your turn](05-case-study-and-design-checklist.md)

If you have little time, read 1 and 4.
