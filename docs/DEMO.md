# Demo video plan (target 2:30, must be under 3:00)

Open two windows side by side before recording: one as **Meera Nair**, one as **Arjun Rao**.

| Time | On screen | Say |
| --- | --- | --- |
| 0:00 to 0:15 | The board, full width | "On a cold night, volunteers move donated blankets between collection points and shelters. Two things go wrong: two people set out for the same bundle, or a shelter's needs change while someone is on the way. BlanketRun fixes both." |
| 0:15 to 0:35 | Hover over the woven bar, the pickups, the shelter needs | "This is tonight's stock: delivered, on the way, ready to claim. The most urgent shelters come first." |
| 0:35 to 0:55 | Donate a bundle, "Send where it's needed most" | "A donor adds ten blankets. BlanketRun sends them to the most urgent shelter with room." |
| 0:55 to 1:20 | Two windows. Claim as Meera, then straight away as Arjun on the same ticket | "Meera and Arjun both want this one. Meera gets it. Arjun is told who has it, and nothing changes." |
| 1:20 to 1:40 | Race two claims, two or three times | "Now both requests leave at the same moment. One 200, one 409, one claimant in the database. Every time." |
| 1:40 to 2:05 | As Meera: lower that shelter's blankets below the bundle size, then use "Deliver there instead" | "The shelter's needs drop while Meera is driving. She is warned and sends the bundle where it's needed." |
| 2:05 to 2:30 | The AWS view (see below), then `claimPickup` in `backend/src/repo.ts` | "The claim is one conditional update in DynamoDB. The check and the write are the same operation, so there's no gap to slip through." |

**AWS view.** The rules say the video must show AWS in use.

- *Deployed:* show the page footer reading "Running on AWS", then the DynamoDB console with the claimed item, then the Lambda function.
- *Local:* show `npm run dev` starting DynamoDB Local, the race test passing, and `template.yaml`. Say clearly that this is running locally and is not deployed.

Before submitting: set the video to public or unlisted, and open the link in a signed-out window.
