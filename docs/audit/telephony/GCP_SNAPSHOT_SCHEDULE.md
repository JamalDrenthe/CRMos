# CRMos boot-disk snapshot policy

Compute Engine can attach only one native snapshot schedule to a disk. Keep
one attached daily schedule at 03:00 UTC and retain restore points for 28 days.
This preserves daily restore points and a Sunday restore point in each full
retention week; it deliberately does not pretend a second policy is attached.
The previous Terraform plan included an unattached weekly resource policy.

The trade-off is additional incremental snapshot storage compared with retaining
daily copies for seven days and only four weekly copies. Snapshot billing
depends on changed blocks and retention; review it in a new plan and cost
estimate before approving production. The policy retains existing snapshots
if the source disk is deleted. Those may continue to incur charges.

Scheduled snapshots here are crash-consistent, not application-consistent:
guest flush does not enable a database- or Asterisk-consistent backup on Linux
without tested pre/post hooks. Verify a restore to an isolated, approved
environment before accepting recovery, and validate separate backups for
configuration and private recording data. This change does not provision,
take, delete, or restore any snapshot.

Reference: [Compute Engine one-policy-per-disk limit](https://docs.cloud.google.com/compute/docs/reference/rest/v1/disks/addResourcePolicies).
