/** What a program talks to that isn't part of it, told by the packages it uses and the addresses it calls. Pure. */

export type Service = { name: string; about: string }

const service = (name: string, about: string): Service => ({ name, about })

const DATABASE = service("Database", "keeps the data")

/** By package, in JavaScript, Python, Go, Java, C#, Ruby and PHP. */
const PACKAGES: [RegExp, Service][] = [
  [/^@prisma\/adapter-(?:pg|neon|ppg)/, service("PostgreSQL", "database")],
  [
    /^(?:pg|pg-promise|postgres|@neondatabase|@vercel\/postgres|psycopg2?|asyncpg|Npgsql|github\.com\/(?:lib\/pq|jackc\/pgx))(?:[/.]|$)/,
    service("PostgreSQL", "database"),
  ],
  [
    /^(?:mysql2?|pymysql|MySQLdb|@planetscale)(?:[/.]|$)|go-sql-driver/,
    service("MySQL", "database"),
  ],
  [
    /^(?:better-sqlite3|sqlite3?|aiosqlite|@libsql|node:sqlite)(?:[/.]|$)/,
    service("SQLite", "database"),
  ],
  [
    /^(?:mongodb|mongoose|pymongo|motor|mongoengine|com\.mongodb|go\.mongodb\.org)(?:[/.]|$)/,
    service("MongoDB", "database"),
  ],
  [
    /^(?:redis|ioredis|@upstash\/redis|aioredis)(?:[/.]|$)|go-redis/,
    service("Redis", "keeps things for a moment"),
  ],
  [/^@?supabase(?:[/.]|$)/, service("Supabase", "database and sign-in")],
  [
    /^firebase(?:-admin|_admin)?(?:[/.]|$)/,
    service("Firebase", "database and sign-in"),
  ],
  [/^convex(?:[/.]|$)/, service("Convex", "database")],
  [/^@aws-sdk\/.*dynamodb/, service("DynamoDB", "database")],
  [
    /^(?:@prisma\/client|\.prisma|drizzle-orm|typeorm|sequelize|knex|kysely|@mikro-orm|sqlalchemy|flask_sqlalchemy|sqlmodel|peewee|django\.db|gorm\.io|database\/sql|java\.sql|jakarta\.persistence|javax\.persistence|org\.hibernate|org\.springframework\.data|Microsoft\.EntityFrameworkCore)(?:[/.]|$)|generated\/prisma(?:\/client)?$|Facades\\DB$/,
    DATABASE,
  ],
  [
    /^(?:stripe|@stripe|com\.stripe|Stripe)(?:[/.\\]|$)|stripe-go/,
    service("Stripe", "payments"),
  ],
  [/^@polar-sh(?:\/|$)|^polar_sdk/, service("Polar", "payments")],
  [/^(?:@paddle|paddle)(?:[/.]|$)/, service("Paddle", "payments")],
  [/^razorpay(?:[/.]|$)/, service("Razorpay", "payments")],
  [/^(?:@paypal|paypalrestsdk)(?:[/.]|$)/, service("PayPal", "payments")],
  [/^(?:openai|@ai-sdk\/openai)(?:[/.]|$)/, service("OpenAI", "AI")],
  [
    /^(?:@anthropic-ai|anthropic|@ai-sdk\/anthropic)(?:[/.]|$)/,
    service("Anthropic", "AI"),
  ],
  [
    /^(?:@google\/gen(?:erative-)?ai|google\.gen(?:erative)?ai|@ai-sdk\/google)(?:[/.]|$)/,
    service("Google Gemini", "AI"),
  ],
  [/^(?:groq|groq-sdk|@ai-sdk\/groq)(?:[/.]|$)/, service("Groq", "AI")],
  [
    /^(?:ai|langchain\w*|@langchain|llama_index|ollama|cohere|mistralai|@mistralai|replicate)(?:[/.]|$)/,
    service("AI model", "AI"),
  ],
  [
    /^(?:@huggingface|huggingface_hub|transformers)(?:[/.]|$)/,
    service("Hugging Face", "AI"),
  ],
  [/^elevenlabs(?:[/.]|$)|^@elevenlabs/, service("ElevenLabs", "voices")],
  [/^resend(?:[/.]|$)/, service("Resend", "sends email")],
  [/^(?:@sendgrid|sendgrid)(?:[/.]|$)/, service("SendGrid", "sends email")],
  [
    /^(?:nodemailer|smtplib|postmark|mailgun(?:\.js)?|imapflow)(?:[/.]|$)|^@react-email/,
    service("Email", "sends email"),
  ],
  [/^twilio(?:[/.]|$)/, service("Twilio", "texts and calls")],
  [/^(?:@slack|slack_sdk|slack_bolt)(?:[/.]|$)/, service("Slack", "messages")],
  [
    /^discord(?:\.js|\.py)?(?:[/.]|$)|^@discordjs/,
    service("Discord", "messages"),
  ],
  [
    /^(?:telegraf|grammy|node-telegram-bot-api|telegram|aiogram)(?:[/.]|$)/,
    service("Telegram", "messages"),
  ],
  [
    /^(?:web-push|pywebpush)(?:[/.]|$)/,
    service("Push service", "notifications"),
  ],
  [/^(?:next-auth|@auth)(?:[/.]|$)/, service("Auth.js", "sign-in")],
  [/^better-auth(?:[/.]|$)/, service("Better Auth", "sign-in")],
  [/^@clerk(?:\/|$)/, service("Clerk", "sign-in")],
  [/^(?:@auth0|auth0)(?:[/.]|$)/, service("Auth0", "sign-in")],
  [/^inngest(?:[/.]|$)/, service("Inngest", "runs work in the background")],
  [
    /^(?:bullmq|bull|celery|rq|sidekiq|@trigger\.dev|temporalio|@temporalio)(?:[/.]|$)/,
    service("Job queue", "runs work in the background"),
  ],
  [
    /^(?:kafkajs|kafka|confluent_kafka)(?:[/.]|$)/,
    service("Kafka", "passes messages on"),
  ],
  // "pika" is how Python talks to it.
  [/^(?:amqplib|pika)(?:[/.]|$)/, service("RabbitMQ", "passes messages on")],
  [/^@aws-sdk\/.*s3|^multer-s3/, service("Amazon S3", "keeps files")],
  [/^@vercel\/blob/, service("Vercel Blob", "keeps files")],
  [
    /^(?:cloudinary|next-cloudinary)(?:[/.]|$)/,
    service("Cloudinary", "keeps pictures"),
  ],
  [
    /^(?:uploadthing|@uploadthing)(?:[/.]|$)/,
    service("UploadThing", "keeps files"),
  ],
  [
    /^(?:@aws-sdk|aws-sdk|aws_cdk|boto3|botocore)(?:[/.-]|$)/,
    service("AWS", "cloud"),
  ],
  [
    /^(?:@google-cloud|google\.cloud)(?:[/.]|$)/,
    service("Google Cloud", "cloud"),
  ],
  [
    /^(?:googleapis|google-auth-library|googleapiclient)(?:[/.]|$)/,
    service("Google", "account and files"),
  ],
  [
    /^(?:@octokit|octokit)(?:[/.]|$)|^github$|go-github/,
    service("GitHub", "code"),
  ],
  [/^@notionhq(?:\/|$)|^notion_client/, service("Notion", "notes")],
  [/^(?:algoliasearch|@algolia)(?:[/.]|$)/, service("Algolia", "search")],
  [
    /^(?:@elastic|elasticsearch|meilisearch|typesense)(?:[/.]|$)/,
    service("Search engine", "search"),
  ],
  [
    /^(?:@pinecone-database|pinecone|@qdrant|qdrant_client|chromadb|weaviate\w*)(?:[/.]|$)/,
    service("Vector database", "finds things by meaning"),
  ],
  [
    /^(?:pusher|pusher-js|ably)(?:[/.]|$)/,
    service("Live updates", "tells browsers at once"),
  ],
  [/^(?:@sentry|sentry_sdk)(?:[/.]|$)/, service("Sentry", "collects errors")],
  [/^posthog(?:-\w+)*(?:[/.]|$)/, service("PostHog", "counts visits")],
]

const HOSTS: [RegExp, Service][] = [
  [/(?:^|\.)stripe\.com$/, service("Stripe", "payments")],
  [/(?:^|\.)openai\.com$/, service("OpenAI", "AI")],
  [/(?:^|\.)anthropic\.com$/, service("Anthropic", "AI")],
  [/^generativelanguage\.googleapis\.com$/, service("Google Gemini", "AI")],
  [/(?:^|\.)groq\.com$/, service("Groq", "AI")],
  [/(?:^|\.)github(?:usercontent)?\.com$/, service("GitHub", "code")],
  [
    /(?:^|\.)googleapis\.com$|(?:^|\.)google\.com$/,
    service("Google", "account and files"),
  ],
  [/(?:^|\.)notion\.com$/, service("Notion", "notes")],
  [/(?:^|\.)slack\.com$/, service("Slack", "messages")],
  [/(?:^|\.)discord(?:app)?\.com$/, service("Discord", "messages")],
  [/(?:^|\.)telegram\.org$/, service("Telegram", "messages")],
  [/(?:^|\.)resend\.com$/, service("Resend", "sends email")],
]

/** What describes things of a service, but doesn't ask it anything. */
export const isOnlyShape = (name: string) =>
  /(?:Error|Exception|Type|Types|Options|Config|Props)$/.test(name)

/** The service behind a package. Null: it only helps with writing code. */
export const serviceOf = (from: string): Service | null =>
  PACKAGES.find(([pattern]) => pattern.test(from))?.[1] ?? null

const hostOf = (address: string) =>
  /^https?:\/\/([\w.-]+)/.exec(address)?.[1].toLowerCase()

export const isKnownAt = (address: string) =>
  HOSTS.some(([pattern]) => pattern.test(hostOf(address) ?? ""))

/** What people call the package behind an import. Null: it comes with the language, or can't be told from their own code. */
export function packageOf(from: string, family: string): string | null {
  switch (family) {
    case "js":
    case "rs":
    case "rb":
      return from
    case "py":
    case "pyi":
      return from.split(".")[0]
    case "go":
      return from.includes(".") ? from.split("/").slice(0, 3).join("/") : null
    case "java":
    case "kt":
    case "kts":
    case "scala":
      return /^(?:java|javax|kotlin|scala|android)\./.test(from)
        ? null
        : from.split(".").slice(0, 2).join(".")
    default:
      return null
  }
}

/** The service at an address. Null: it is this computer, or only a name that looks like an address. */
export function serviceAt(address: string): Service | null {
  const host = hostOf(address)
  if (
    !host?.includes(".") ||
    /^[\d.]+$|(?:^|\.)(?:example|test|localhost|local|w3|schema)\.?\w*$/.test(
      host
    )
  )
    return null
  return (
    HOSTS.find(([pattern]) => pattern.test(host))?.[1] ??
    service(host.replace(/^(?:www|api)\./, ""), "another website")
  )
}

const SQL_DATABASES = new Set(["PostgreSQL", "MySQL", "SQLite"])

/** Where tables are kept. */
export const isDatabase = ({ name }: Service) =>
  name === DATABASE.name || SQL_DATABASES.has(name) || name === "MongoDB"

/**
 * What a service is called here. "Database" is all that a library like Prisma tells, and says nothing new when only one
 * kind of database is used.
 */
export function namerFor(services: Service[]): (found: Service) => Service {
  const known = services.filter(({ name }) => SQL_DATABASES.has(name))
  return (found) =>
    found.name === DATABASE.name && known.length === 1 ? known[0] : found
}
