# Operations and rollback

## Start and monitor

1. Verify the approved database endpoint and service status. Confirm that the runtime account is restricted and the private configuration is readable only by authorized staff.
2. Start the database if required, the approved application service and then the same-origin frontend service using the administrator's documented controls. Check the expected HTTPS host, redirect behavior and certificate.
3. Verify the homepage and /api/public/semesters/. An empty list is valid before publication. Check a published schedule and confirm management actions require authentication. Check the two header logos and footer on a print preview.
4. Monitor service errors and disk space. Keep credentials, session cookies, import contents and student or staff records out of diagnostic exports. Review login throttling before a multi-worker installation because its cache is process-local.

For planned shutdown, stop new requests and writes, allow in-flight operations to finish, verify backups and stop the application service. Stop a database only if it is dedicated and the administrator authorized that operation.

## Backup and recovery

Use an approved, protected destination outside the web root. Back up only the designated application database in a consistent snapshot. Do not mix in test schemas. Save the schema, table data, and any required stored objects. Back up configuration, approved assets and uploaded media separately with restricted access. Record the time, software versions, operator, digest and restore evidence. Retention and storage locations require institutional direction.

The P6 development rehearsal used a dedicated MySQL dump, byte comparison of the restored schema and ordered data, and a separate synthetic role check. Those workstation scripts target fixed development names. They are not production service controls and are excluded from this release.

An authorized recovery rehearsal must use an isolated empty destination. Verify the backup source and integrity, then compare migrations, schedules, subjects, meetings, roles, copied names and positions, publication status, shared participants, combined and rotating room assignments, authorization history and rendered output. Stop on mismatch. Never restore a rehearsal over live or development records. Escalate actual data recovery to the administrator and owner for a separately approved plan.

## Rollback

Suspend writes and traffic for incorrect data, access violations, missing assets, an unavailable service or a failed upgrade. Preserve diagnostic evidence and take a protected snapshot if authorized. Restore the previous approved build and configuration together. Check database compatibility first. This candidate includes 0006 and 0007 schema changes and metadata-only 0008 since P7. Never automatically reverse a migration or restore over the application database. Keep the service isolated if the schema is incompatible. After approval, confirm logins, term isolation, public access and print rendering on the prior version before reopening. Record the result and any follow-up.
