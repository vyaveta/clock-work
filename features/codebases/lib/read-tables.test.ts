import assert from "node:assert/strict"
import { test } from "node:test"
import { factsOf } from "./read"

/** "users (User): id* text, org_id int | org_id > orgs" */
const tables = (path: string, source: string) =>
  factsOf(path, source).tables.map(
    ({ name, also, fields, links, change }) =>
      `${change ? `${change} ` : ""}${name}${also ? ` (${also})` : ""}: ` +
      fields
        .map(({ name, type, key }) => `${name}${key ? "*" : ""} ${type}`.trim())
        .join(", ") +
      (links.length
        ? ` | ${links.map(({ field, to, many }) => `${field} >${many ? ">" : ""} ${to}`).join(", ")}`
        : "")
  )

test("SQL", () => {
  assert.deepEqual(
    tables(
      "db/schema.sql",
      `-- create table no (id int);
CREATE TABLE IF NOT EXISTS public."users" (
  id BIGSERIAL PRIMARY KEY,
  email varchar(255) NOT NULL UNIQUE,
  price numeric(10, 2) DEFAULT 0, -- in euros
  note text DEFAULT 'a, b (c)'
);
create table members (
  user_id bigint not null references users (id) on delete cascade,
  team_id int,
  primary key (user_id, team_id),
  constraint fk foreign key (team_id) references "teams"("id")
);
ALTER TABLE ONLY "users" ADD COLUMN IF NOT EXISTS age int, ADD CONSTRAINT x FOREIGN KEY ("team") REFERENCES teams(id);
ALTER TABLE users ALTER COLUMN age SET NOT NULL;
DROP TABLE IF EXISTS old;
`
    ),
    [
      "users: id* bigserial, email varchar(255), price numeric(10, 2), note text",
      "members: user_id* bigint, team_id* int | user_id > users, team_id > teams",
      "more users: age int | team > teams",
      "gone old: ",
    ]
  )
})

test("SQL in code, also when the name of the table is kept elsewhere", () => {
  assert.deepEqual(
    tables(
      "src/db.ts",
      "const USERS = `${SCHEMA}.users`\nawait sql(`create table if not exists ${USERS} (\n  id text primary key,\n  data jsonb not null\n)`)"
    ),
    ["users (USERS): id* text, data jsonb"]
  )
  assert.deepEqual(
    tables(
      "db.py",
      'cur.execute("""CREATE TABLE notes (\n id INTEGER PRIMARY KEY,\n text TEXT\n)""")'
    ),
    ["notes: id* integer, text text"]
  )
})

test("a Prisma schema", () => {
  assert.deepEqual(
    tables(
      "prisma/schema.prisma",
      `model User {
  id    String @id @default(cuid())
  role  Role   @default(USER) // what they may do
  posts Post[]
  tags  Tag[]
  @@map("users")
}
model Post {
  author   User   @relation(fields: [authorId], references: [id])
  authorId String
  n        Int?
  @@id([authorId, n])
}
model Tag { 
  id Int @id
  users User[]
}
enum Role { USER ADMIN }
`
    ),
    [
      "User (users): id* String, role Role | posts >> Post, tags >> Tag",
      "Post: authorId* String, n* Int? | authorId > User",
      "Tag: id* Int | users >> User",
    ]
  )
})

test("Drizzle", () => {
  assert.deepEqual(
    tables(
      "src/schema.ts",
      `export const users = pgTable("app_users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
})
export const posts = pgTable("posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  authorId: integer("author_id").references(() => users.id, { onDelete: "cascade" }),
}, (t) => [index("a").on(t.authorId)])
`
    ),
    [
      "app_users (users): id* serial, name text",
      "posts: id* uuid, authorId integer | authorId > users",
    ]
  )
})

test("Mongoose, and collections that are only named where they are used", () => {
  assert.deepEqual(
    tables(
      "models/post.js",
      `const postSchema = new mongoose.Schema({
  title: { type: String, required: true },
  author: { type: Schema.Types.ObjectId, ref: "User" },
  tags: [String],
  likes: [{ type: ObjectId, ref: 'User' }],
}, { timestamps: true })
module.exports = mongoose.model("Post", postSchema)
`
    ),
    [
      "Post: _id* ObjectId, title String, author ObjectId, tags String[], likes ObjectId[] | author > User, likes >> User",
    ]
  )
  assert.deepEqual(
    tables(
      "store.ts",
      `const a = db.collection<Plan>("plans")\nconst b = collection(db, "users")`
    ),
    ["plans: ", "users: "]
  )
})

test("classes of TypeORM", () => {
  assert.deepEqual(
    tables(
      "photo.entity.ts",
      `@Entity("photos")
export class Photo {
  @PrimaryGeneratedColumn("uuid")
  id: string

  @Column({ type: "text", nullable: true })
  @IsOptional()
  description?: string

  @ManyToOne(() => User, (user) => user.photos, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: User

  @OneToMany(() => Like, (like) => like.photo)
  likes: Like[]
}
`
    ),
    ["Photo (photos): id* string, description string | user > User"]
  )
})

test("models of Django and SQLAlchemy", () => {
  assert.deepEqual(
    tables(
      "blog/models.py",
      `from django.db import models
class Base(models.Model):
    created = models.DateTimeField(auto_now_add=True)
    class Meta:
        abstract = True

class Post(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    parent = models.ForeignKey("self", null=True, on_delete=models.CASCADE)
    tags = models.ManyToManyField("blog.Tag")

    class Meta:
        db_table = "posts"
`
    ),
    [
      "Post (posts): id* Auto, title Char, author ForeignKey, parent ForeignKey | author > User, parent > Post, tags >> Tag",
    ]
  )
  assert.deepEqual(
    tables(
      "models.py",
      `class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    name = Column(String(50))
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    posts = relationship("Post", back_populates="author")

class Hero(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    team: int = Field(foreign_key="teams.id")
`
    ),
    [
      "User (users): id* Integer, name String, team_id int | team_id > teams",
      "Hero: id* int | None, team int | team > teams",
    ]
  )
})

test("a Rails schema and Java's entities", () => {
  assert.deepEqual(
    tables(
      "db/schema.rb",
      `create_table "posts", force: :cascade do |t|
    t.string "title", null: false
    t.references :user
    t.index ["title"], name: "x"
  end
  add_foreign_key "posts", "teams"
`
    ),
    [
      "posts: id* bigint, title string, user_id references | user_id > users",
      "more posts:  | team_id > teams",
    ]
  )
  assert.deepEqual(
    tables(
      "Order.java",
      `@Entity
@Table(name = "orders")
public class Order {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String status = "new";
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    private User user;
    @OneToMany(mappedBy = "order")
    private List<Item> items;
    public Long getId() { return id; }
}
`
    ),
    ["Order (orders): id* Long, status String, user User | user > User"]
  )
})

test("code that only looks like it makes tables", () => {
  assert.deepEqual(
    tables("a.ts", `const text = "create table for two"\nconst t = table("a")`),
    []
  )
  assert.deepEqual(tables("a.py", `class User:\n    name = Column(1)`), [])
  assert.deepEqual(tables("a.test.ts", "`create table a (id int)`"), [])
})
