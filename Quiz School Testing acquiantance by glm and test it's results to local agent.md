The QuizSchool application has undergone capability-constrained QA in GLM Web.

Before modifying anything, inspect the existing QA reports, feature inventory, defect registry, automated test suites, checkpoint manifest, database schema and migration documentation.

Do not restart the entire manual QA process.

First establish a verified local baseline by:

1. Verifying the exported source and database artifacts.
2. Installing the documented dependencies.
3. Configuring the local runtime and database.
4. Starting the application successfully.
5. Executing the existing automated regression suite.
6. Comparing local results against the GLM baseline.
7. Investigating newly failed tests.
8. Completing tests previously marked as blocked, deferred or prepared but unexecuted.
9. Executing staged LAN capacity tests for 100+ participants.
10. Verifying internet-independent operation, network recovery, database integrity and competition endurance.

Preserve existing working functionality and approved competition rules.

Do not rewrite the application merely because the deployment environment has changed.

Retest manually where automation is unavailable, functionality has changed or environment-specific differences introduce risk.

The final objective is to validate the application on its actual target infrastructure and establish evidence-backed competition readiness.