# CRMos rollout status

**16 December 2026: production calling is on hold.** The CRM web app remains available at [crmos.one](https://crmos.one/). A merged commit, successful CI run, Terraform plan, or successful website deployment is not evidence that real calling is operational.

The reviewed telephony code is already on `main` via [the runtime merge](https://github.com/JamalDrenthe/CRMos/commit/8da5eff3b5a31a805da7b18a4a2f1cf76cae42e5). The later [onboarding update](https://github.com/JamalDrenthe/CRMos/commit/831aba4a1c5de80a3302deea94296b0f7d5a7b62) is also on `main`.

| Earlier proposal | Where its functionality now lives |
| --- | --- |
| [#21](https://github.com/JamalDrenthe/CRMos/pull/21) and [#22](https://github.com/JamalDrenthe/CRMos/pull/22) | The current Cloud Shell bootstrap, billing check, and read-only production-plan safeguards supersede the older branches. |
| [#23](https://github.com/JamalDrenthe/CRMos/pull/23) and [#26](https://github.com/JamalDrenthe/CRMos/pull/26) | The current Firebase Admin runtime and private recording pipeline retain the earlier behavior and include newer queue, verification, and source-retention safeguards. |

These older branches should not be replayed over the newer implementation. The web app can be maintained independently. While calling is on hold, do not apply the telephony production plan, publish its runtime, enable routing or recording, or make live test calls. When the rollout is explicitly resumed, review a fresh plan and complete the [production acceptance checklist](./PRODUCTION_ACCEPTANCE.md) before announcing that calling is live.
