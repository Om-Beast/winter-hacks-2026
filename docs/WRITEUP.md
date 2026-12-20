# BlanketRun: project write-up

**The problem.** On a cold night, volunteer groups move donated blankets and clothes between collection points and shelters using chat threads. Two people set out for the same bundle. A shelter fills up while a volunteer is on the way. Warm things end up in the wrong place.

**What we built.** BlanketRun is one shared board. Donors add a bundle, volunteers claim and deliver it, and coordinators update what each shelter needs. The board shows what is delivered, on the way and ready to claim, with the most urgent shelters first.

**The hard part.** Two volunteers can tap Claim in the same instant. We solve that in DynamoDB, not in the interface: a claim is a single conditional `UpdateItem` that only succeeds while the pickup is still available. One volunteer gets HTTP 200. The other gets HTTP 409 with the name of the person who got there first.

Needs can also change mid-route. Completing a delivery is a DynamoDB transaction across the pickup and the shelter. If the shelter no longer needs the whole bundle, neither record changes, and the volunteer is offered shelters that do.

**Where AWS fits.** Amazon API Gateway receives requests, AWS Lambda runs the API and serves the site, and Amazon DynamoDB holds the data and settles every race. An AWS SAM template defines all of it, and the Lambda role can only read and write that one table.

**How we know it works.** Automated tests send simultaneous claims over HTTP and read the result straight from the database, including 25 volunteers at once for 20 rounds. When we remove the condition, the test fails, so it really does detect the bug. The board has a "Race two claims" button that does the same thing live.

**What is missing.** There is no sign-in yet, so volunteers choose a name. Amazon Cognito would come next.

**AI tools used.** Claude Opus 5.5 for architecture, implementation, tests and documentation. ChatGPT for independent architecture and security review.
