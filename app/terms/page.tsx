import type { Metadata } from "next"
import Link from "next/link"
import { ContactLine, LegalPage, List, Section } from "@/components/legal/legal-page"

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The rules for using Clock Work: your account, acceptable use, plans, and our responsibilities.",
}

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="These terms are the agreement between you and Clock Work about your use of the app and website. By creating an account or using Clock Work you agree to them. If you do not agree, please do not use it."
      other={{ href: "/privacy", label: "Privacy Policy" }}
    >
      <Section id="service" title="1. What Clock Work is">
        <p>Clock Work lets you build workflows that connect triggers to actions (email, AI, Google services, chat apps, databases, web requests and more) and runs them as background jobs. It also includes tools such as a job campaign for writing and sending application emails. Features change over time, and some depend on services run by others.</p>
      </Section>

      <Section id="account" title="2. Your account">
        <List>
          <li>You must be at least 16 and able to enter a binding agreement.</li>
          <li>Give accurate information and keep your sign-in details and saved keys secure. You are responsible for what happens under your account.</li>
          <li>Tell us promptly if you think someone else has used your account.</li>
        </List>
      </Section>

      <Section id="use" title="3. Acceptable use">
        <p>You may use Clock Work only for lawful purposes and in line with the rules of every service you connect. You must not:</p>
        <List>
          <li>send spam or unsolicited bulk messages, or use the job campaign to mass-contact people who have not been a fair target for your application. Honour requests to stop and keep your Never email list up to date;</li>
          <li>send messages by SMS, WhatsApp, email or chat to people who have not agreed to receive them where the law or the service requires agreement;</li>
          <li>harass, deceive or impersonate anyone, or send malware, scams or illegal, hateful or sexually explicit content;</li>
          <li>collect personal data unlawfully or scrape websites in breach of their rules or the law;</li>
          <li>break, probe or overload Clock Work or other people&apos;s systems, bypass limits, or use another person&apos;s account or credentials without permission;</li>
          <li>use the service to resell access, or to build a competing product from it, without our written permission.</li>
        </List>
        <p>The limits built into the app (for example how many executions and emails you can run each day) are part of these rules. We may suspend or restrict an account that breaks them, and we may report illegal activity.</p>
      </Section>

      <Section id="google" title="4. Google and other connected services">
        <p>When you connect Google or any other service, you are giving Clock Work permission to act for you there, and you must follow that service&apos;s terms (for Google, including the Gmail and Google API Services policies). What we do with Google data is described in our <Link className="underline" href="/privacy">Privacy Policy</Link>. Those services are not ours: we are not responsible for their availability, limits, changes or charges.</p>
        <p>Your workflows act in your name. You are responsible for what they send, create, change or delete, so test them before you let them run on real data.</p>
      </Section>

      <Section id="content" title="5. Your content">
        <p>You own what you create and upload. You give us permission to store, process and display it only as needed to run Clock Work for you. If you make a workflow public you also let other people view and copy it, and you confirm you have the right to share it and that it holds no private information you do not want shared. You can unpublish it, but copies others already made stay with them.</p>
      </Section>

      <Section id="ai" title="6. AI features">
        <p>AI steps and writing tools produce text that can be wrong, incomplete or unsuitable. Read what they write before you rely on it or send it. You are responsible for emails, answers and messages sent with their help, and for the AI keys and provider terms you use.</p>
      </Section>

      <Section id="plans" title="7. Plans and payments">
        <p>Clock Work has a free tier with daily limits. You can buy a paid plan or extra capacity, and the price and what it includes are shown at checkout. Payments are processed by our payment provider, and taxes may apply. Unless the checkout says otherwise, a paid plan renews until you cancel it, and cancelling stops the next renewal. Payments are not refunded except where the law requires it or we say so.</p>
      </Section>

      <Section id="availability" title="8. Availability and changes">
        <p>We work to keep Clock Work running but do not promise it will always be available, error-free or that a workflow will run at an exact time. We may change, pause or end features, and we will try to give notice of changes that matter. Do not use Clock Work as the only safeguard for something critical.</p>
      </Section>

      <Section id="ending" title="9. Ending your use">
        <p>You can stop using Clock Work and ask us to delete your account at any time. We may suspend or close an account that breaks these terms, puts others at risk, or has been unused for a long time, and we will say why where we can. Sections that by nature continue (such as 5, 10 and 11) stay in force afterwards.</p>
      </Section>

      <Section id="disclaimer" title="10. No warranty">
        <p>Clock Work is provided &quot;as is&quot; and &quot;as available&quot;. To the fullest extent the law allows, we give no warranties, express or implied, including of fitness for a particular purpose, accuracy or uninterrupted service.</p>
      </Section>

      <Section id="liability" title="11. Limit of liability">
        <p>To the fullest extent the law allows, Clock Work and the people behind it are not liable for indirect or consequential loss, lost profit, lost data or lost opportunities (such as a job you did not get), or for anything caused by a service we do not control. Our total liability for any claim is limited to the amount you paid us in the three months before it arose, or, if you paid nothing, a nominal amount. Nothing here limits liability that cannot be limited by law. You agree to cover loss caused by your own breach of these terms or by what your workflows send.</p>
      </Section>

      <Section id="law" title="12. Law and disputes">
        <p>These terms are governed by the laws of India, and the courts of India have jurisdiction, unless the law where you live gives you rights that cannot be waived. We would like to hear about a problem first and try to settle it informally.</p>
      </Section>

      <Section id="changes" title="13. Changes and contact">
        <p>We may update these terms. When a change matters we will change the date at the top and, where we can, tell you in the app. Using Clock Work after a change means you accept it. Questions about these terms:</p>
        <ContactLine />
        <p>See also our <Link className="underline" href="/privacy">Privacy Policy</Link>.</p>
      </Section>
    </LegalPage>
  )
}
