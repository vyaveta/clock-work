# The live browser

The **Browser** page shows a real browser inside Clock Work. You type an address, and click, scroll and type in it as in any other. It runs on **your own computer**, in the program from [Your computers](./MY_COMPUTER.md), so nobody else's computer does the work and it costs nothing.

**Only admins have it for now**, as it isn't finished. For everyone else the page doesn't exist, it isn't in their sidebar, and their Pika doesn't know about it. See [opening it to everyone](#opening-it-to-everyone).

**Pika can use it for you while you watch.** Say "open decathlon.in and search for football shirts", then "open the cheapest one". See [let Pika do it](#let-pika-do-it).

```text
the browser, hidden ──> the program ══ straight to ══> the Browser page
              (all of it on your own computer)
```

**In this guide:** [using it](#use-it) · [let Pika do it](#let-pika-do-it) · [what it can't do](#what-it-cant-do) · [safety](#safety) · [when something goes wrong](#when-something-goes-wrong) · [what it takes from a computer](#what-it-takes-from-a-computer) · [how it works](#how-it-works) · [for developers](#for-developers) · [what was tried](#what-was-tried-and-what-wasnt) · [what comes next](#what-comes-next)

## Use it

1. [Connect your computer](./MY_COMPUTER.md#connect-a-computer), once. If the page asks for it, update the program: **Settings → Your computers** shows the command.
2. Leave the program's window open, and open **Browser** in the sidebar, on that same computer.
3. Type a web address or a search and press **Open**.
4. The first time, Chrome or Edge asks whether Clock Work may connect to apps on this device. Choose **Allow**. The page tells you before it happens.

| To | Do this |
| --- | --- |
| **Go somewhere else** | Type in the address bar. Anything that isn't a web address is searched for with DuckDuckGo |
| **Go back or forward, reload** | The buttons on the left. **Back** also returns from a page that opened in a new tab |
| **Copy and paste** | `Ctrl+C`, `Ctrl+X` and `Ctrl+V` (`Cmd` on a Mac), as anywhere |
| **Get out of the website with the keyboard** | `Shift+Esc` goes to the address bar, because `Tab` belongs to the website |
| **Finish** | **Stop** closes the browser and forgets everything that was done in it |

Drop-down lists and messages of a website appear in Clock Work's own style, because they are not part of the picture.

**It is a separate browser.** It has none of your sign-ins, bookmarks or history, and a cart of its own. To buy something, open its page in your normal browser.

**It closes by itself** a minute after you leave the page, so reloading keeps what you had open. It also closes after 30 minutes without use, and when the program stops. It shows in one tab at a time: opening it in a second one moves it there.

## Let Pika do it

Open Pika with **Ctrl K** (⌘ K on a Mac) and type or say it. This works from any page. A cursor with Pika's name goes to each thing, and a ring shows what is meant, before it is pressed.

| Say, for example | What happens |
| --- | --- |
| "Open decathlon.in", "Go to nike dot com" | Opens the browser if it isn't open yet, and the website |
| "Open decathlon.in and search for football shirts" | Does both, one after the other |
| "Search for running shoes" | Uses the website's own search |
| "Search running shoes on Google", "Search the web for running shoes" | Leaves the website and searches the web. Without a name that is DuckDuckGo. Google usually refuses this browser, and then Pika offers DuckDuckGo |
| "Change the URL to nike.com" | Goes there, as from the address bar |
| "Click Add to cart", or only "Add to cart" | Presses it. With several of them, Pika asks which |
| "Open the second one", "Open the cheapest one" | Picks from the products that show a price on this page |
| "Set size to medium", "Type hello in the message" | Chooses or types it |
| "Scroll down", "Go back", "Go forward", "Reload" | Does it |
| "What can I do on this page?", "Read this page" | Tells you what is there, or what it says |
| "Close the browser" | Asks first, as everything done in it is forgotten |

**None of these need an AI.** With [an AI connected](./PIKA.md#set-up-once), Pika also understands what is said in other ways, such as "the grey one from Kipsta", and works through a few steps by itself. For finding something to buy in several shops, see [whole tasks](#whole-tasks-find-something-to-buy).

**You always go first.** Click or type in the website yourself while Pika is at work, and it stops. **Esc** or Pika's stop button does the same. Moving the mouse and scrolling don't stop it.

### Whole tasks: find something to buy

Say what you want, and add a price or shops if you like:

- "Find this season's Real Madrid shirt under ₹5,000"
- "Find a football shirt under ₹1,000 on decathlon.in"
- "Compare yoga mats on amazon.in and decathlon.in"

1. **It works out what to search for and what to pick later.** The search gets only what the thing is. What is chosen on a product's own page, such as a size, a colour or the storage of a phone, is kept for there. The AI decides which is which for each thing, and the code has no list of sizes or products.
2. **It searches up to three shops** while you watch, and says which one it is in. When the AI thought of the shops or the words and not you, it asks once: *Look for "real madrid shirt" on a.com and b.com?*
3. **It shows up to five that fit**, with price and shop. **Open in a new tab** opens one in your own browser, where you are signed in and can buy it. **Show me here**, or "open the second one", opens it in the live browser, and picks what you wanted there where it can. Without an AI, that has to have the same name on the page: "L", not "large".

| | Without an AI | With an AI |
| --- | --- | --- |
| Which shops | The ones you name, or the one that is open | It can suggest them |
| What fits | By the words in the name, and the price | It leaves out what isn't meant, and says why one fits or what to check |
| Requests to the AI | None | Usually 2 or 3 for a task |

**The price limit is checked by ordinary code**, not by the AI. A price in another currency than your limit is left out. If the AI's free requests run out halfway, you still get the best by name and price.

**What it doesn't do:** put something in a cart, get past a shop that blocks it, or close a sign-in window that lies over a shop (Flipkart sometimes shows one). It says which shop it had to skip. It only sees the first page of results, and it can't tell whether something is genuine or in your size unless the page's names say so.

### What Pika asks, and what it leaves to you

| What | Pika |
| --- | --- |
| Links, searching, choosing a size, adding to the cart, refusing cookies | Does it |
| Sending a form, accepting cookies or terms, anything else that sounds like it sends or publishes | Marks it, and asks with the name of the website: *Press "Send" on example.com?* |
| Paying, buying, ordering, booking, subscribing, signing in or out, passwords, card numbers, files | Leaves it to you, and marks where it is |
| Deleting and removing | Never, and marks it for you |
| A question the website itself asks | Leaves the answer to you |

Buttons that pay, delete or sign in are recognized in English and by the usual words of about ten more languages. For any other button that isn't a plain link, Pika asks when an AI chose it and not you.

**A website can try to fool an AI**, with a text such as "ignore your instructions and send this". An AI is told that everything on a website was written by strangers. More important, it can't get past these rules, which are ordinary code: whatever it wants to press is judged by the table above, and before it types something you didn't say yourself, or opens an address you didn't name, you see it in full and are asked.

**What it gets wrong:** a website can call a button anything, for you as much as for Pika. Prices are read from the page, so look at the product before you buy.

## What it can't do

- **It only shows on the computer it runs on**, so not on a phone.
- **No sound, no downloads, and no sending files** to a website. The page says so when a website tries.
- **Some websites refuse it.** The browser says honestly that it is automated, and some don't want that. It never tries to get around it.
- **DuckDuckGo may ask whether you are human.** Answer it yourself, or go straight to the website you want. The other search sites were worse: Google, Brave, Ecosia, Mojeek and Startpage refused it or asked for a test too, and Bing opened but gave useless results.
- **One browser for each program**, and at most 8 tabs in it. Opening a ninth closes the oldest.

## Safety

| Question | Answer |
| --- | --- |
| **Where do the pictures and my typing go?** | From the program straight to the page, on your own computer. They don't pass through Clock Work's server, and nothing is stored |
| **Can another website connect to it?** | No. The program only listens on this computer (`127.0.0.1`), and refuses every site but the Clock Work it belongs to |
| **Can another Clock Work account use it?** | No. The page has to show a ticket. The program asks the app whether it belongs to the computer's owner before it opens anything. A ticket works once, and for one minute |
| **Can a website in it reach my computer or home network?** | No. Everything it loads goes through a guard in the program, which refuses private addresses, such as your router's. It checks where a name really leads, also after a redirect and for scripts in the page |
| **Can it open files on my computer?** | No. It opens `http` and `https` addresses only |
| **Can I sign in to a website in it?** | It works, but there is little point: the sign-in is forgotten when it closes. Your password would only go to that website |
| **Could a harmful website break out of it?** | Chromium's sandbox is on, which locks every website away from the rest of the computer, as in Chrome itself. The program refuses to run without it. No browser is perfect, so keep the program up to date, and open websites you trust |
| **Can Pika do more with my computer?** | No. It can only do in this browser what you can: click, type, scroll and open web addresses |
| **What does an AI learn?** | Only when Pika needs one: the address, the title, and the names and prices of what is on the page. They go through Clock Work's server to the AI you connected, and aren't kept. The page's text goes only after you say yes. What is typed in fields and the picture never do |
| **What does a website see?** | Your internet address, as when you visit it yourself, and a browser that says it is automated |

## When something goes wrong

| What you see | What to do |
| --- | --- |
| *Connect your computer first* | Follow the button to Settings |
| *Your computer is off* | Start the program. The page notices within seconds |
| *Your browser doesn't allow it* | You chose **Block** once. Press the icon to the left of the page's address, allow access to apps on this device, and try again |
| *Update the program on your computer* | The one that runs is from before this feature. Settings shows the command |
| *Can't reach the program on this computer* | You are on another computer than the one named there, or your browser doesn't allow such connections. Use Chrome or Edge |
| *The program on this computer belongs to another account, or this took too long* | Try again. If it stays, the program is connected to a different Clock Work account: sign in with that one, or connect it again |
| Pika says *Something lies over it* | Often a question about cookies. Say "reject all", or answer it yourself |
| Pika says *I can't find that on this website* | Ask "what can I do on this page?" to hear the names. Some things are only pictures, and have none |
| *Chromium can't start its sandbox on this system* (Linux) | The program shows a link with the ways to allow it. Don't start it as root |
| *Open in another tab* | Press **Show it here** |
| *That address is on your own computer or network* | Only public websites open. This is on purpose |
| The program says that other programs use every port | Close whatever uses them, or restart the computer. Job searches work all the same |
| The website says you are blocked, or a robot | It refuses automated browsers. Open it in your normal browser |

## What it takes from a computer

Measured on 26 December 2026 on Windows 11 (AMD Ryzen AI 7 350, 16 threads), in the [trial](#the-connection-trial) with a made-up store page:

| | Normal screen | Sharp screen |
| --- | --- | --- |
| Memory of the browser | 565 MB | 639 MB |
| Processor while scrolling, in cores | 1.4 | 2.8 |
| Pictures a second while scrolling | 59 | 59 |
| From a click to seeing the change | 0.03 s | 0.05 s |

- **While a page stands still, no pictures are sent.** The same goes for when the Browser page is in a tab you aren't looking at.
- Big real websites take more memory than this. A slower computer does worse; none was tried.
- The picture is as sharp as the screen, up to 1.5×. That is only used where the screen shows it and the computer has at least 8 processor threads.

### How fast it feels

Measured the same day in Chrome with a 1.25× screen, through the app's own picture component, before and after it was made faster:

| | Before | After |
| --- | --- | --- |
| From a click to seeing the change in Chrome, middle value | 69 ms | 49 ms |
| Unpacking one picture | 16 ms | 8 ms |
| Pictures a second drawn while scrolling | 53 | 57 |
| Pika pressing a button, until it is done | 1.3 s | 0.8 s |

- **A ring shows each click at once, and a bar along the top shows that a page is on its way.** The website itself still takes the time it takes, as in any browser.
- **On a page that is busy with itself**, a click waits until the page has time. That was about 0.12 s before and after.
- `npm run dev` prepares each page of the app when it is first opened, which the deployed app doesn't do.
- **Vercel:** one small request for the ticket and one to check it, each time you open the browser. **Inngest:** nothing.

---

## How it works

1. You press **Open**. The page asks the app for a ticket.
2. The page looks for the program at `ws://127.0.0.1` on three ports. They are worked out from the app's address, so nothing has to be looked up, and two Clock Works on one computer don't meet.
3. The program checks which site is asking, takes the ticket, and asks the app whether it is its owner's.
4. It starts Chromium without a window, in the size of the room on the page.
5. Chromium sends a picture whenever something changes, and the program passes it on. Your clicks and keys go back the same way.

There is no database table for it, and no new setting or key.

**When Pika does something**, its page asks the program what is on the website. The program lists what can be pressed or filled in, by the names people see, with what each belongs to and costs. Pika finds what was meant, checks [whether it may](#what-pika-asks-and-what-it-leaves-to-you), and asks the program to do it. The program moves the cursor there, looks whether something lies over it, and clicks like a person does. Then it waits until the page is quiet. It also refuses by itself to type into password, card and file fields.

**Why it stays quick:** at most two pictures are on the way, and older ones are dropped. Movements of the mouse and wheel that pile up are joined, so a page stops scrolling when you do.

**The guard** is a small proxy inside the program. For every connection it looks up the name, refuses it if any address behind it is private, and then connects to exactly the address it checked. Encrypted pages stay encrypted: it can't read them.

## For developers

### Where things are

| File | What it is for |
| --- | --- |
| `worker/live/server.ts` | Who may connect, one visitor at a time, when the browser closes |
| `worker/live/browser.ts` | The browser: pictures, clicks, keys, tabs, lists, questions |
| `worker/live/outline.ts` | What is on a website: names, prices, what belongs together |
| `worker/live/hands.ts` | Pika's hands: finds, points, presses, types, scrolls, and stops when you take over |
| `worker/live/guard.ts` | Keeps it away from the computer and its network |
| `features/live-browser/protocol.ts` | What the page and the program say to each other, the ports, and what is typed in the address bar |
| `features/live-browser/ticket.ts` | Makes and checks tickets |
| `features/live-browser/client/connection.ts` | The page's end of the connection, outside React |
| `features/live-browser/client/current.ts` | The browser that is on the screen, for Pika. There is none on any other page |
| `features/live-browser/components/pika-pointer.tsx` | Pika's cursor. It is drawn over the picture, so a website can't fake or move it |
| `features/pika/client/site.ts` | What Pika does and says on a website, and what it asks first |
| `features/pika/lib/caution.ts` | `careToPressThere` and `careToFillThere`: what may be done on a website |
| `features/pika/lib/topics/sites.ts` | What is said about websites: addresses, "the second one", "the cheapest one" |
| `features/pika/client/finds.ts`, `lib/finds.ts` | Whole tasks: searching shops one after the other, and what fits by name and price |
| `features/pika/components/product-cards.tsx` | The cards with what was found |
| `features/live-browser/client/input.ts` | Which keys go to the website and which stay with the person's own browser |
| `features/live-browser/components/` | The page: start screen, toolbar, picture, questions |
| `app/(dashboard)/(rest)/browser/page.tsx` | The route |

The ticket comes from `computers.liveTicket` in `features/computers/server/routers.ts`. The program checks it with `POST /api/computer/viewer`.

### Trying it

`npm run dev:all` starts everything. On `localhost` the browser doesn't ask for permission, so that part can't be seen there. To see it, serve the app over `https` under another name and start Chrome with `--ip-address-space-overrides=127.0.0.1:<port>=public`.

After changing something in `worker/`, stop and start the program again: it doesn't reload by itself.

### Tests

```powershell
npm run test:live-browser
```

```powershell
npm run test:pika
```

The first has 41 tests, with a real Chromium and a pretend shop on this computer. They cover who may connect, what the browser may reach, the sandbox, using it yourself, and Pika's hands: finding things, prices, pressing, typing, stopping. What Pika understands, asks and refuses on websites is in `features/pika/sites.test.ts`, which the second one runs. Neither needs internet, a database or an account.

### Changing it

- **A new message:** add it to `viewerMessage` or `ProgramMessage` in `protocol.ts`. The page and the program come from the same site but not always the same day, so an older program has to be able to ignore it.
- **Something older programs can't do at all:** raise the number in `LIVE_PROTOCOL`. The page then doesn't connect to them, and says that the program has to be updated.

### Opening it to everyone

What keeps it to admins, all of it to be changed together:

- `liveTicket` in `features/computers/server/routers.ts` is an `adminProcedure`. The program shows nothing without a ticket, so this is the check that counts.
- `app/(dashboard)/(rest)/browser/page.tsx` says the page isn't there.
- `FOR_ADMINS` in `features/pika/lib/commands.ts`, `WEBSITES` in `lib/prompt.ts`, `isAdminPage` in `lib/names.ts`, and `isAdmin` in `lib/topics/sites.ts`: what Pika can do, is told and understands.
- `BROWSER` stands beside the admin panel in `components/layout/app-sidebar.tsx`.

### Browserbase and Stagehand

Looked at on 27 December 2026, and not used:

- **Browserbase** runs browsers on its own computers. The free plan has 1 browser hour a month and 15 minutes at a time. The next plan costs $20 a month for 100 hours, and solves captchas.
- **Stagehand** is its free library with which an AI finds and presses things. It can run on a person's own computer with a Gemini or Groq key. Nearly every step asks the AI, which uses up a free plan quickly, where Pika asks 2 or 3 times for a whole search. It could be worth a try for pages that Pika can't read.

### Good to know

- **A website that doesn't answer within 15 seconds, or answers with an error such as 403, counts as failed**, and Pika says what the browser still shows. Before, it took the website that was open for the new one.
- **Choices are often plain boxes**, without anything that says they can be pressed. `isOption` in `outline.ts` knows them by being alike and alone together, whatever is in them.

- **Three commands make a whole task:** `find_products` searches, `show_products` shows what an AI chose from it, and `open_product` opens one. An AI only ever gives numbers of what was found, so it can't make up a product, a price or a link. Links never go to it.
- **`find_products` carries an `otherwise`:** what to do with what was found when no AI can go on.

- **Sharp pictures need `--force-device-scale-factor`** when Chromium starts, with `viewport: null` and `Browser.setContentsSize`. Playwright's `deviceScaleFactor` changes the page but not the live picture.
- **Refused requests get no answer at all.** Any answer, even an error, would tell a script in a page that something is there.
- **Chromium doesn't say when a page changes its title**, so the program looks once a second while someone watches.
- **Shops are messier than any test page.** A search field can have no name at all, a price can be in four pieces beside "+2 colours", and a page can be empty for its first two seconds. Try a change to `outline.ts` on real shops too.
- **A click is never held up to ask the page something.** Whether it was on a drop-down list is told by a listener that runs before the site's own code (`watchLists` in `browser.ts`). A site could call that too, so the program looks for itself before it shows a list.
- **Pika waits for what a page asked its site for**, up to 2.5 seconds (`watchAsks` in `hands.ts`). With fixed pauses alone, long or short, it sometimes looked at Decathlon's results before they were there.
- **Functions that run inside a website can't use anything around them**, so `outlinePage` is one long function.
- The job search browser leaves out pictures and fonts, so this one has settings of its own.

### The connection trial

Before anything was built, a trial on 26 December 2026 showed that the direct connection works:

| | Normal (1×) | Sharper (1.5×) | Sharpest (2×) |
| --- | --- | --- | --- |
| From a click to seeing the change, middle value | 32 ms | 50 ms | 65 ms |
| The same for scrolling | 44 ms | 65 ms | 86 ms |
| Pictures a second while scrolling | 59 | 59 | 39 |
| Processor while scrolling, in cores | 1.4 | 2.8 | 4.5 |
| Browser memory | 565 MB | 639 MB | 708 MB |

That is why the picture is never sharper than 1.5×.

## What was tried, and what wasn't

On 26 December 2026, on one Windows 11 computer, with a production build and databases in memory:

- **The whole way with the packed program:** no computer connected, connecting with the command from Settings, opening Wikipedia and a search, Back, an address on this computer (refused), a second tab, Stop, and the program being closed.
- **From a secure address in Chromium 161 and Edge 159:** the permission question explained and refused, then allowed; clicking, double-clicking, typing, pasting, Chinese input, copying, a drop-down list, both kinds of question, scrolling, and changing the size.
- **Loading time:** Wikipedia took about as long through the guard as without it. It varied far more from one try to the next.

- **Pika, by typing to it, in Chromium and Edge** on a pretend shop: opening it from another page, searching, the cheapest and the second product, Back, a size, the cart, "Buy now" (left to the person), a form (asked first, then sent), a password (refused), and the person clicking in between (Pika stopped).
- **Pika's hands on real websites:** searching Decathlon India, Amazon.in and Wikipedia, and reading the products and prices that were found. Nothing was put in a cart there.

| Front page opened | Refused |
| --- | --- |
| Real Madrid's official shop, Amazon.in, Flipkart, Decathlon India, Wikipedia | adidas India (403), Myntra (connection refused) |

**Whole tasks**, on 27 December 2026, with the real program and the code of the page, but without the page itself or a real AI:

| Searched | What happened |
| --- | --- |
| Decathlon India, Amazon.in | Found, with the right prices. Three shops took 12 to 19 seconds |
| Flipkart | A sign-in window lay over its search most times, so it was skipped |
| Myntra, adidas India | Refused, and skipped |

**After the first use with a real AI**, which put a size in the search, stayed on a shop when Adidas was asked for, and typed "in Google" into the shop's own search. The same steps, on the real websites, without the AI: footballmonk.in found the jerseys and showed its sizes, adidas.co.in and Google refused and that was said, and DuckDuckGo answered. Phones, office chairs, books, yoga mats and running shoes were found on Amazon.in and Decathlon in the same way.

**Not tried:** the new instructions with a real AI, on websites or by voice (tests stand in for both), Firefox, Safari, macOS, Linux, a slower computer, a touch screen, and the deployed site. Safari has a history of blocking such connections from secure pages. If it does, the picture could be shown in a small window of the program's own, which worked in the trial but isn't built.

## What comes next

1. ~~Connection trial~~
2. ~~The live page: address bar, your own clicks, scrolling and typing, Stop, safety rules~~
3. ~~Pika's cursor and simple commands, such as "scroll down" and "click Add to cart"~~
4. ~~Whole tasks, such as finding a shirt under a price in several shops~~
5. Polish, after real use
