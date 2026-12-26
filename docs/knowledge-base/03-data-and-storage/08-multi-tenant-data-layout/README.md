# Multi-tenant data layout

A company sells an online tool for dentists. 400 practices use it. They all use the same program and the same database. One morning, a dentist in Lyon opens the list of patients and sees names from a practice in Berlin.

One line of the program was wrong:

```sql
SELECT name FROM patients WHERE last_name = 'Martin';
```

It should have said *which practice*. For the company, this is the worst mistake of all. It is not about speed. It is about trust.

Each customer company of such a tool is called a **tenant**. This lesson has two questions: how do you keep the tenants apart, and where does each one's data live?

## Ownership and isolation boundaries

Every patient and every appointment belongs to exactly one tenant. So these tables get the column `tenant_id`, and every query on them must use it.

Do not confuse the tenant with the user. Dr. Martin works on Mondays in Lyon and on Fridays in Paris. She is one user with a role in *two* tenants. So "who is it?" is not enough. The program must also know in which practice she is working now, and check that she belongs to it.

## Tenant-scoped keys

Put the tenant into the keys, too:

```text
Patient(tenant_id, patient_no, name)               key: (tenant_id, patient_no)
Appointment(tenant_id, appointment_no, patient_no) points to (tenant_id, patient_no)
```

This gives you two things. Each practice can count its patients from 1. And an appointment in Lyon cannot point to a patient in Berlin, because the database compares both columns.

## Tenant context in queries

Where does the program get the `tenant_id`? A browser sends `tenant=lyon` with its request. If you simply believe it, everybody can write `tenant=berlin` there. So take it from the sign-in: check that this user is a member of this practice, and only then use it.

People forget things, and there are 300 queries in the program. So do not rely on memory:

- **One place adds the condition.** All queries go through one function that always adds `tenant_id`.
- **The database checks, too.** Some databases can refuse rows of another tenant, even if the query has forgotten the condition. In PostgreSQL this is called **row-level security**.
- **Test it.** Create two tenants with a patient number 1 each. Sign in to one, and try to read the other's.

And think of the work that runs at night. An export or a report has no signed-in user, so it needs the `tenant_id` as part of its task.

## Storage layouts

Where do the 400 practices live? There are two clear ways, and a mix:

| | All in the same tables | A database for each tenant |
|---|---|---|
| New customer | One new row | A new database |
| Change a table | Once | 400 times |
| Cost of a tiny customer | Almost nothing | A whole database |
| One forgets `tenant_id` | **Sees other people's data** | Sees nothing foreign |
| Bring back yesterday's data for one customer | Difficult: pick out their rows | Easy: restore their database |
| One customer has very much traffic | The others feel it | The others do not, if it has its own server |

Begin with the same tables. 390 of the 400 practices are tiny, and 400 databases would be a lot of work for nothing.

But one customer is a chain with 200 locations, and it makes a third of all the traffic. It also demands that its data stay in Germany. It gets its own database on its own server. This is the **mix**: the small ones together, a few large ones alone.

For this, you need a small table that says where each tenant lives:

```text
TenantPlace(tenant_id, database, region)
```

The program looks here first. Never put the place into the ID of a patient, because then a tenant could never move.

## Moving a tenant to a dedicated database

A tenant that grows will move one day. Because every row has its `tenant_id`, you can find everything that belongs to it. Copy the rows, bring over the changes that arrive meanwhile, compare the two, and then change one row in `TenantPlace`. The IDs stay the same. How to do this without a pause is in [evolution and data migration](../../05-general-design-patterns/10-evolution-and-data-migration/README.md).

It is the same if a customer leaves and says "delete everything". The tables are only the beginning. The files, the search index, the report store and the backups have copies, too. With the `tenant_id` everywhere, you can find them. Without it, you can only hope.
