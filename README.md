# BlanketRun

BlanketRun gets donated blankets and winter clothes from collection points to the shelters that need them, and makes sure two volunteers never set out for the same bundle.

Built for **AWS Winter Hacks 2026** (WeMakeDevs and AWS Builder Center), on the Blanket Run brief.

![The BlanketRun board](docs/board.png)

## The problem

On a cold night a volunteer group juggles three moving lists: what has been donated, what each shelter needs, and who is already on the way. Two things break that:

1. **Two volunteers claim the same bundle.** One of them crosses the city for nothing.
2. **A shelter's needs change mid-route.** Blankets arrive where nobody needs them any more.

BlanketRun handles both in the database, not in the browser.

## What it does

- **Donors** add a bundle at a collection point. It goes to the most urgent shelter with room for it, or one they choose.
- **Volunteers** claim a pickup, deliver it, or put it back.
- **Coordinators** update what a shelter needs. Any volunteer already heading there is warned and offered another shelter that needs the bundle.
- **Everyone** sees the same stock: delivered, on the way, ready to claim.
- **Race two claims** on the board sends two real claim requests at once and shows both HTTP responses.

## Architecture

```mermaid
flowchart LR
  U[Browser<br/>React + TypeScript] -->|HTTPS| G[Amazon API Gateway<br/>HTTP API, throttled]
  G --> L[AWS Lambda<br/>Node.js 22, arm64<br/>API and static site]
  L -->|Conditional UpdateItem<br/>TransactWriteItems<br/>Consistent Query| D[(Amazon DynamoDB<br/>one on-demand table)]
  L --> C[CloudWatch Logs]
  S[AWS SAM template] -.defines.-> G & L & D
```

One Lambda function serves both the API and the built site, so there is one URL, no CORS, and one thing to deploy.

### How a claim works

```mermaid
sequenceDiagram
  participant M as Meera
  participant A as Arjun
  participant L as Lambda
  participant D as DynamoDB
  par same moment
    M->>L: POST /pickups/42/claim
  and
    A->>L: POST /pickups/42/claim
  end
  L->>D: UpdateItem IF status = AVAILABLE (Meera)
  L->>D: UpdateItem IF status = AVAILABLE (Arjun)
  D-->>L: Updated, claimedBy = Meera
  D-->>L: ConditionalCheckFailed + current item
  L-->>M: 200 OK
  L-->>A: 409 "Meera Nair claimed this pickup first."
```

The check and the write are one `UpdateItem` ([`claimPickup`](backend/src/repo.ts)). DynamoDB applies writes to an item one at a time, so there is no gap between "is it free?" and "it's mine". No locks, no queue, no read-then-write.

### How the other races are handled

| Race | Protection |
| --- | --- |
| Two volunteers claim one pickup | Conditional `UpdateItem`; the loser gets `409 ALREADY_CLAIMED` naming the winner |
| The winner's connection drops and they retry | Same volunteer gets `200` with `replay: true`; nothing is written twice |
| Needs drop while a volunteer is driving | Delivery is one transaction over pickup and shelter. If the shelter needs fewer than the bundle holds, both writes roll back: `409 NEED_CHANGED` with other shelters to try |
| "Delivered" tapped several times | The pickup condition lets it count once |
| Two coordinators edit one shelter, or a delivery lands mid-edit | Version check: `409 STALE_NEEDS` instead of overwriting newer numbers |
| Stock totals drifting | There is no separate stock counter. Totals are computed from the pickups, so available + on the way + delivered always equals donated |

## API

| Method and path | Purpose |
| --- | --- |
| `GET /dashboard` | Totals, shelters, stock by collection point, pickups, recent activity |
| `GET /pickups` | All pickups |
| `POST /pickups` | Donate a bundle: `{item, quantity, donor, pointId, shelterId?}` |
| `POST /pickups/{id}/claim` | `{volunteerId, volunteerName}` gives `200` or `409` |
| `POST /pickups/{id}/complete` | `{volunteerId, shelterId?}`; `shelterId` reroutes the delivery |
| `POST /pickups/{id}/release` | `{volunteerId}` puts a claimed pickup back |
| `PUT /shelters/{id}/needs` | `{needs, urgency?, expectedVersion}` |

Errors look like `{"error": {"code": "ALREADY_CLAIMED", "message": "..."}}`. Unknown fields, wrong types and out-of-range numbers are rejected with `400` before the database is called.

## Run it

You need Node.js 20.11+, and either Java 17+ (for example Amazon Corretto) or Docker for the local database.

```bash
npm ci
npm run dev      # http://localhost:3000
```

This starts [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html), Amazon's downloadable DynamoDB, adds sample data, and runs the same Lambda handler behind a small HTTP adapter. **This mode is local and does not touch AWS**; the page footer says which mode you are in.

### Deploy to AWS

You need AWS credentials, the AWS CLI and the SAM CLI.

```bash
npm ci
npm run deploy   # region ap-south-1 unless AWS_REGION is set
```

It builds, runs `sam deploy`, adds sample data, then races claims against the live API and reads the result back from DynamoDB. Remove everything with `sam delete --stack-name blanketrun`.

## Tests

```bash
npm test                                # 14 tests
npm run test:race -- <api-url> 2 5      # 2 volunteers, 5 rounds, against any running copy
```

The main test ([`claim-race.test.ts`](backend/test/claim-race.test.ts)) creates one pickup, sends two claims at once over HTTP, and checks for exactly one `200`, exactly one `409`, and one claimant when the item is read straight from the database. A second test does it with 25 volunteers for 20 rounds. The database calls are not mocked: tests run against DynamoDB Local.

We also checked that the test can fail. With the condition removed from the update, both volunteers "win" and the test goes red.

One thing DynamoDB Local cannot show is transaction conflicts, so the retry rule for those is tested with stand-in errors.

## Limits we know about

- **No sign-in.** Volunteers pick a name, so anyone with the link can act as anyone. Amazon Cognito is the next step before real use.
- **Sized for one city.** Pickups share a partition so that reads are strongly consistent. A bigger rollout would key them by city.
- **Sample data is fictional.**

## Credits

- Libraries: React, Vite, esbuild, tsx, AWS SDK for JavaScript v3.
- Typeface: [Anek Latin](https://github.com/EkType/Anek) by Ek Type, SIL Open Font License.
- [`dynamo-db-local`](https://github.com/chrisguttandin/dynamo-db-local) packages Amazon's DynamoDB Local for development. It is not deployed.

**AI tools used:** Claude Opus 5.5 (architecture, implementation, tests and documentation) and ChatGPT (independent architecture and security review).

## License

[MIT](LICENSE)
