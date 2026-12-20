# Blanket Run
 
A coordination app that turns a pile of donated blankets and jackets into useful deliveries. It shows what each collection point has, what shelters have asked for, and which pickups volunteers have claimed, and it keeps stock accurate even when two volunteers go for the same bundle or a shelter's needs change mid-route.
 
Built for the **Winter Hacks** hackathon (challenge: *Blanket Run*).
 
---
 
## The problem
 
Volunteer groups collect donated winter clothing and deliver it to shelters. Two things go wrong in practice:
 
1. **Double claims.** Two volunteers pick the same bundle, and stock counts drift.
2. **Changing needs.** A shelter changes its request while a volunteer is already on the road.
 
Blanket Run is designed around solving exactly these two problems.
 
---
 
## How it works
 
There are three roles, each with its own screen.
 
### Volunteer
The person who moves items from a collection point to a shelter.
 
- Sees open need units posted by shelters (for example, "10 blankets needed at Nizamuddin Shelter").
- Chooses a transport mode, which caps how many units they can hold at once: **foot = 5, bike = 15, car = 50** items.
- Picks the collection point to collect from.
- Claims a unit, marks it **Picked up**, then marks it **Delivered**.
- Gets an amber alert banner if the shelter cancels a unit they have claimed.
- A **Navigate** button opens Google Maps directions: to the collection point before pickup, and to the shelter after pickup.
 
### Shelter
The place that needs items.
 
- Posts a need by choosing blankets or jackets and entering a quantity. The quantity is split into fixed-size units (for example, 25 blankets becomes 2 units of 10 and 1 unit of 5).
- Sees a live list of its units with status badges and the claiming volunteer's name.
- Can cancel an open or claimed unit. If a volunteer had claimed it, the unit is released back to open and the stock is restored automatically.
 
### Collection point
The donation hub that holds physical stock.
 
- Sees live stock: **available / reserved / delivered** for blankets and jackets.
- Updates how many items are physically on hand.
- Sees the units claimed from its location and can confirm a pickup (either the collection point or the volunteer can mark it).
 
### Flow
 
```
Shelter posts a need
        |
Volunteer claims it         (stock: available -> reserved)
        |
Pickup confirmed            (volunteer or collection point)
        |
Volunteer delivers          (stock: reserved -> delivered)
```
 
Unit statuses: `OPEN -> CLAIMED -> PICKED_UP -> DELIVERED` (or `CANCELLED`).
 
---
 
## How double claims are prevented
 
Giving each unit a unique ID is not enough, because two volunteers can both see the same unit as available and tap Claim at the same moment. The guarantee comes from the database:
 
- Claiming runs as **one database transaction** that does two things together:
  1. Changes the unit from `OPEN` to `CLAIMED`, **only if** its status is still `OPEN`.
  2. Moves the unit's quantity from `available` to `reserved` at the collection point, **only if** enough stock is available.
- If either step fails, **neither is applied**. The losing volunteer receives a clear "already claimed" (or "not enough stock") response.
- Stock columns have database constraints so they can never go negative.
- Stock is **reserved** at claim time but only counted as **delivered** after drop-off, so abandoned or cancelled claims can be released with the numbers staying correct.
 
## How mid-route changes are handled
 
- **Claimed but not yet picked up:** if the shelter cancels, the unit is released back to `OPEN` and reserved stock returns to available, in a single transaction.
- **Already picked up:** the unit is flagged so the volunteer sees an amber alert on their claimed unit.
 
---
 
## Tech stack
 
- **Frontend:** React + Vite + TypeScript
- **Database and auth:** PostgreSQL (hosted on Supabase) with email and password login
- **Atomic logic:** database functions called from the frontend
- **Tests:** property tests for the core rules (stock never negative, a second claim on the same unit is rejected, available + reserved + delivered is conserved)
 
> Adjust this section to match exactly what your repo uses.
 
---
 
## Running it locally
 
### Prerequisites
- Node.js (current LTS)
- A free Supabase project
 
### Setup
 
1. Clone the repo and install dependencies:
   ```bash
   git clone <your-repo-url>
   cd <repo-folder>
   npm install
   ```
2. In your Supabase project, open the **SQL Editor** and run `schema.sql`, then `seed.sql` (Delhi demo data).
3. Copy `.env.example` to `.env` and fill in your values:
   ```
   VITE_SUPABASE_URL=<your project url>
   VITE_SUPABASE_ANON_KEY=<your anon key>
   ```
4. Start the app:
   ```bash
   npm run dev
   ```
5. Run the tests:
   ```bash
   npm run test:property
   ```
 
> Adjust the folder names and commands above to match your repo. Never commit `.env`.
 
### Resetting the demo
Re-run the reset or seed script in the Supabase SQL Editor to return to a clean demo state.
 
### Quick demo
1. Sign up as a **shelter** and post a need.
2. In two different browser windows, sign in as two **volunteers** and claim the same unit at the same time. One succeeds and the other is rejected with "already claimed."
3. Watch stock move from available to reserved to delivered on the **collection point** screen.
4. As the shelter, cancel a claimed unit and watch the volunteer's alert appear.
 
---
 
## A note on AWS
 
This hackathon asks for projects built on AWS. The original plan for Blanket Run was **AWS Amplify, Lambda and DynamoDB**, and the first stage of that build was completed. However, **AWS account activation and payment verification could not be completed in time**, so none of the services were provisioned and **this submission does not run on AWS**. The backend was rebuilt on PostgreSQL so a working product could still be delivered.
 
The design maps directly onto the AWS services:
 
| Current | AWS equivalent |
|---|---|
| Postgres transaction with a conditional `UPDATE ... WHERE status = 'OPEN'` | DynamoDB `TransactWriteItems` with `ConditionExpression` |
| Database functions for claim, pickup, deliver, cancel | Lambda functions invoked through Amplify custom mutations |
| Supabase Auth with a role picked after sign-up | Amplify Auth (Cognito) with a `UserProfile` model |
| Polling every 4 seconds | AppSync subscriptions |
 
---
 
## Assumptions
 
- All data is **simulated**. The collection points, shelters and coordinates in the Delhi seed are demo data, not real organizations.
- Need units are fixed-size chunks (up to 10 items) so that no bundle ever has to be split during delivery.
- Capacity limits per transport mode are simple item-count constants, not real weights.
- Screens refresh by polling every 4 seconds rather than using realtime subscriptions.
 
## Future work
 
- Real-time updates instead of polling.
- Nearest-shelter sorting and automatic reroute suggestions when a shelter's need changes mid-route.
- Embedded maps with live routes.
- Real weights per item type for capacity calculations.
- Notifications (SMS or push) for volunteers and shelters.
- Move the backend to AWS as originally planned.
 
---
 
## AI tools used
 
- **Claude (Anthropic):** system design, the atomic-claim approach, planning, prompts and documentation.
- **Kiro (AWS):** code generation and implementation.
 
---