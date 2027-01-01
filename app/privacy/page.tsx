import type { Metadata } from "next"
import Link from "next/link"
import { ContactLine, LegalPage, List, Section } from "@/components/legal/legal-page"

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What Clock Work collects, how it uses Google user data and other information, and the choices you have.",
}

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="Clock Work is a visual workflow automation app. You build workflows on a canvas, connect your own accounts and services, and the app runs them for you in the background. This policy explains what information Clock Work handles, why, and what you can do about it."
      other={{ href: "/terms", label: "Terms of Service" }}
    >
      <Section id="summary" title="In short">
        <List>
          <li>We handle your information only to run the workflows and features you set up.</li>
          <li>We do not sell your data, and we do not use your Google data for advertising.</li>
          <li>We ask for Google permissions only for the features you choose to use, and you can take them back at any time.</li>
          <li>Passwords and keys you save as credentials are stored encrypted.</li>
        </List>
      </Section>

      <Section id="collect" title="1. Information we collect">
        <p><strong>Account information.</strong> When you sign up or sign in (with email and password, or with Google or GitHub) we receive your name, email address and, with Google or GitHub, your profile picture. We also keep a session so you stay signed in.</p>
        <p><strong>What you create.</strong> Your workflows and the settings of each step, credentials you save (API keys, tokens, connection details), files you upload (images, a resume), run history (what each step received and returned), your job campaign data (jobs, drafts of emails, your career details, your Never email list and, if you turn on the reply tracker, who answered your job emails and the first words of each answer), notifications and your preferences.</p>
        <p><strong>Your life quests.</strong> What you write in Life Quests (your quests, what you did, and your talk with Pika) is kept in a database that you connect with its URL, not in ours. We store which database that is, when and on which devices you want to be reminded, and which calendar you chose. We open your database when you use the page and when a reminder is due. A reminder says what is due, and stays in your notifications until you remove it or 90 days have passed.</p>
        <p><strong>Your payments in Money.</strong> Who you paid, how much and when, transaction IDs, the screenshots and voice messages you send, and your chats about them are kept in a database that you connect with its URL, not in ours. We store which database that is, your currency and your time zone. What you send passes through our server on its way, and we do not keep it. An admin who connects another app to their own payments makes a key for it. We keep only a fingerprint of that key, its name and when it was used.</p>
        <p><strong>Your Secret Keeper vault.</strong> Passwords and private notes are encrypted in your browser, with a key that only your master password, your recovery key or your three answers open. What is encrypted goes to a database that you connect with its URL. We store which database that is, your three questions (encrypted), a part of the key that is of no use without your answers, and when wrong answers were given. We can&apos;t read your vault, and can&apos;t open it if you lose all three. No AI is used.</p>
        <p><strong>Data your workflows handle.</strong> When a workflow runs it reads and writes data in the services you connected: for example a Google Sheet row, the text of an email, or a message to send. That data passes through Clock Work while the workflow runs, and the parts needed to show you what happened are kept in the run history.</p>
        <p><strong>Payment information.</strong> If you buy a plan, payment is handled by our payment provider (Polar). We receive the status of your plan and a reference to the purchase. We never see or store your card number.</p>
        <p><strong>Technical information.</strong> Error reports and basic diagnostics (the page, the kind of error, the browser) so we can fix problems. If you report a problem from an error screen, we receive what you choose to send.</p>
        <p><strong>Your computer, if you connect one.</strong> Some job boards are searched by a small program that you run on your own computer. We store the computer&apos;s name and system, the version of the program, when it was last on, and a fingerprint of its key. We send it only your own searches, and what it finds, or why it could not, comes back to your workflow. The same program runs the browser of the Browser page, which only admins have for now. What you open and do there stays between your computer and the websites you visit: we do not receive or store it. The one exception is when Pika uses a website for you with an AI you connected. Then the address, the title and the names of what is on that page, such as its buttons and products, go through our server to that AI, and the page&apos;s text only after you say yes. Never what is typed in its fields, and we do not keep any of it. The program sends us nothing else from your computer.</p>
        <p><strong>Push notifications.</strong> If you turn them on, we store the address your browser gives us to deliver notifications to it, the kind of browser and device, and which of your sign-ins it belongs to, so that you can choose your devices.</p>
      </Section>

      <Section id="google" title="2. Google user data">
        <p>Clock Work lets you sign in with Google and connect a Google account so your workflows can use Google services. We request only the permissions a feature needs, and only when you connect it or use that feature:</p>
        <List>
          <li><strong>Gmail, send email</strong> (<code>gmail.send</code>): to send the emails your workflows and job campaign send from your own address.</li>
          <li><strong>Gmail, read email</strong> (<code>gmail.readonly</code>): only for the Gmail trigger, which starts a workflow when a matching email arrives, for showing that an email was sent, and, if you turn it on, for the job campaign&apos;s reply tracker. The tracker looks for answers to your job emails and for emails that came back. It opens only messages in those conversations or from the addresses and companies you wrote to, and delivery notices from mail servers. No AI reads them.</li>
          <li><strong>Google Sheets</strong> (<code>spreadsheets</code>): to read and write the spreadsheets you point a workflow at, and to start a workflow when a row is added.</li>
          <li><strong>Google Drive</strong> (<code>drive</code> or <code>drive.file</code>): to find, read, create and organise the files and folders you point a workflow at, and, for Google Docs, to create and fill documents.</li>
          <li><strong>Google Calendar</strong> (<code>calendar.events</code>, <code>calendar.calendarlist.readonly</code>): to create and change events you ask a workflow to make, to put the quests you choose in Life Quests into your calendar and keep them up to date there, and to let you pick which calendar. For quests we only write the events we made ourselves, and read no others.</li>
        </List>
        <p><strong>How we use it.</strong> Google data is used only to provide the features you asked for, in the workflows you build, in your job campaign and in your life quests. We keep the access tokens Google gives us, stored encrypted, so your workflows can keep running while you are away. We do not read your Google data for any other purpose, do not use it to serve ads, and do not use it to train AI models.</p>
        <p><strong>Who sees it.</strong> No person at Clock Work reads your Google data, except where you send it to us yourself (for example in a problem report) or where the law requires it. Google data is not sold or shared with anyone else. The one exception that depends on you: if you add an AI step, a message step or another service to a workflow and feed it Google data, the data you choose goes to that service so the step can work (see section 4).</p>
        <p><strong>Limited Use.</strong> Clock Work&apos;s use and transfer of information received from Google APIs to any other app will adhere to the{" "}
          <a className="underline" href="https://developers.google.com/terms/api-services-user-data-policy#additional_requirements_for_specific_api_scopes" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
        <p><strong>Taking access away.</strong> You can disconnect Clock Work at any time at <a className="underline" href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>. Workflows that need that access will then stop and tell you why. You can also delete a saved Google connection from Credentials inside the app.</p>
      </Section>

      <Section id="use" title="3. How we use information">
        <List>
          <li>To run your workflows, send what they send, and show you the results.</li>
          <li>To provide features: the job campaign, life quests and their reminders, notifications, sharing a workflow publicly, the Explore page and your profile.</li>
          <li>To keep the service safe: limits on how much can run and be sent, checks against misuse, and spam protection.</li>
          <li>To take payments, give you the plan you bought and answer your questions.</li>
          <li>To find and fix errors and improve the app.</li>
        </List>
      </Section>

      <Section id="sharing" title="4. Who we share information with">
        <p>We do not sell your information. We share it only with the services that help us run Clock Work, and with services you ask a workflow to use:</p>
        <List>
          <li><strong>Hosting, database and background-job providers</strong> that store your data and run workflows for us.</li>
          <li><strong>Error monitoring</strong> (Sentry), which receives error reports with limited technical detail.</li>
          <li><strong>Payments</strong> (Polar), which handles checkout for plans.</li>
          <li><strong>Services you connect or choose.</strong> When a step uses an AI provider (such as Google Gemini, Groq, OpenAI or Anthropic), a chat or messaging service (Slack, Discord, Telegram, WhatsApp, Twilio), a database, GitHub or any other service, the data you put in that step is sent to it, using your own account or key. Those services have their own privacy policies.</li>
          <li><strong>Job boards that your own computer searches.</strong> If you connect a computer, it opens those boards itself. They see its IP address and what you search for, as when you visit them yourself, but not who you are.</li>
          <li><strong>Sources for learning a language.</strong> Words you look up are sent to a dictionary (FreeDictionaryAPI.com, Wiktionary) and to Tatoeba for examples, without anything about you. Your browser plays recordings straight from Wikimedia and jsDelivr, which see its IP address. When you talk with Pika in a language, what is said goes to the AI you connected, and we do not keep it.</li>
          <li><strong>The AI you talk with about your life.</strong> When you talk with Pika in Life Quests, what you say, the end of that talk, your open quests and what you asked Pika to remember go to the AI you connected, with your own key. Your quests and reminders work without an AI.</li>
          <li><strong>The AI you talk with about your payments.</strong> In the Money chat, your voice messages, your screenshots and what you write go to the AIs you connected, with your own key, together with the part of your list that the question is about. On the free plan of Google Gemini, Google may use what is sent to improve its products. Payments you write down in the form go to no AI.</li>
          <li><strong>Apps that an admin connects.</strong> An app with a key from an admin can read, and if the admin allows it change, that admin&apos;s own payments. It can&apos;t reach anyone else&apos;s, and gets no screenshots, voice messages or chats.</li>
          <li><strong>Other people</strong> only when you choose: a workflow you make public can be seen and copied by others. Private details in it (accounts, addresses, values you typed into some steps) are removed from the public copy, but check what you publish. Your public profile shows only what you choose to show.</li>
          <li><strong>Authorities</strong> where the law requires it.</li>
        </List>
      </Section>

      <Section id="security" title="5. How we protect it">
        <p>Credentials and access tokens are encrypted before they are stored. Connections use HTTPS. Access to your data is limited to your own account, and the server checks that every request is for something you own. No system is perfectly secure, so please use strong passwords and keep your keys private.</p>
      </Section>

      <Section id="retention" title="6. How long we keep it">
        <p>We keep your information while your account is open. Run history is kept so you can look back at what happened. When you delete a workflow, credential or file it is removed from your account. When you ask us to delete your account we delete your account information, workflows, credentials and files, except what we must keep for legal or payment records, and what remains in backups until they expire.</p>
      </Section>

      <Section id="choices" title="7. Your choices and rights">
        <List>
          <li>See, change and delete your workflows, credentials, files, job campaign data, life quests and payments inside the app. Your quests and payments are in your own database, so they stay there when you delete your account here, until you delete them.</li>
          <li>Disconnect Google at any time (section 2), disconnect a computer in Settings, and choose which notifications you receive.</li>
          <li>Ask for a copy of your information, a correction, or deletion of your account.</li>
          <li>Stop emails from job campaigns by adding addresses to your own Never email list. People who receive an email sent through Clock Work can ask the sender to stop.</li>
        </List>
        <p>To use a right that needs our help, contact us (section 10). Depending on where you live you may have further rights under the law there, and we will honour them.</p>
      </Section>

      <Section id="cookies" title="8. Cookies and similar storage">
        <p>We use a session cookie to keep you signed in, and your browser&apos;s local storage for settings such as theme, text size and your last choices in a form. We do not use advertising cookies.</p>
      </Section>

      <Section id="children" title="9. Children">
        <p>Clock Work is not meant for anyone under 16, and we do not knowingly collect information from them. If you think a child has given us information, contact us and we will delete it.</p>
      </Section>

      <Section id="contact" title="10. Changes and contact">
        <p>We may update this policy. When we make a change that matters we will change the date at the top and, where we can, tell you in the app. Questions about this policy or requests about your information:</p>
        <ContactLine />
        <p>See also our <Link className="underline" href="/terms">Terms of Service</Link>.</p>
      </Section>
    </LegalPage>
  )
}
