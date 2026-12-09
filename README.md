# Clock Work

Clock Work is a visual workflow automation app. Build workflows in a node editor, connect triggers to actions, and run workflows as background jobs. The authenticated dashboard lets you manage workflows, credentials, and execution history.

## Features

- Create and edit workflows in a visual, node-based editor.
- Start workflows manually or from scheduled, Google Forms, and Stripe events.
- Use steps such as HTTP requests, AI model prompts, job scraping, HR email lookup, and Gmail sending.
- Run connected steps in order with Inngest and review workflow executions.
- Store users and workflow data in PostgreSQL with Prisma.

## Tech stack

Next.js, React, TypeScript, tRPC, Prisma, PostgreSQL, Inngest, Better Auth, and React Flow.

## Run locally

Requirements: Node.js, npm, and a PostgreSQL database.

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local `.env` file with the database and authentication settings. See [AUTH_README.md](./AUTH_README.md) for the required authentication variables. Add provider keys and service credentials for the integrations you want to use.

3. Generate the Prisma client and apply migrations:

   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```

4. Start the app and Inngest development server:

   ```bash
   npm run dev:all
   ```

   The app is available at [http://localhost:3000](http://localhost:3000). Alternatively, run `npm run dev` and `npm run inngest:dev` in separate terminals.

## Useful scripts

- `npm run build` — build the production app.
- `npm run start` — run the production build.
- `npm run lint` — check the code with ESLint.
- `npm run typecheck` — run the TypeScript type checker.
- `npm run format` — format TypeScript and TSX files.
