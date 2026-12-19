import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { absoluteUrl, siteConfig } from "@/lib/site";

const contactEmail = "ankitgoel042@gmail.com";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for Urologics, an FRCS Urology preparation platform with courses, quizzes, mocks, AI viva practice, and mentor-led learning.",
  alternates: {
    canonical: "/privacy-policy",
  },
  openGraph: {
    title: "Urologics Privacy Policy",
    description:
      "How Urologics collects, uses, stores, and protects information for app-based FRCS Urology preparation.",
    url: absoluteUrl("/privacy-policy"),
    images: [
      {
        url: absoluteUrl(siteConfig.defaultOgImage),
        width: 500,
        height: 500,
        alt: "Urologics logo",
      },
    ],
  },
};

const sections = [
  {
    title: "1. Data Controller and Contact",
    body: [
      "For privacy and data protection purposes, Urologics is the controller of personal information collected through the Urologics website, mobile app, admin systems, and learner platforms.",
      `You can contact us about privacy, GDPR, UK GDPR, account deletion, data access, correction, or portability requests at ${contactEmail}.`,
    ],
  },
  {
    title: "2. Information We Collect",
    body: [
      "Account information such as your name, email address, login provider, user ID, and guest access email when you choose to continue as a guest.",
      "Profile information such as your display name, profile photo, country, phone number, and other details you choose to add.",
      "Learning activity such as courses opened, video progress, bookmarks, quiz answers, mock exam attempts, scores, AI viva attempts, feedback reports, and learning history.",
      "Device and app information such as device type, operating system, app version, push notification token, crash logs, diagnostics, and basic usage events needed to operate and improve the app.",
      "When you use AI Viva, we collect the name you enter, your microphone audio, the conversation transcript, the practice case, your examiner and mode selections, and session details such as the duration. We also receive the score and feedback generated from your answers.",
      "If you use AI-assisted plan search on our website, we collect the search terms you enter.",
    ],
  },
  {
    title: "3. How We Use Information",
    body: [
      "To create and manage your account, authenticate access, and provide guest access where available.",
      "To deliver courses, videos, chapter quizzes, mocks, AI viva sessions, feedback, scoring, bookmarks, and progress tracking.",
      "To check free or premium access and show content according to your subscription or entitlement.",
      "To send important app notifications, learning reminders, announcements, and support messages where permitted.",
      "To keep the app secure, fix issues, improve performance, and understand which learning features are useful to students.",
    ],
  },
  {
    title: "4. Lawful Basis for Processing",
    body: [
      "Where EU or UK data protection law applies, we process account, access, course, payment, and learning data where necessary to provide the Urologics service or perform a contract with you.",
      "We process security, fraud prevention, diagnostics, service reliability, and abuse-prevention data based on our legitimate interests in operating and protecting Urologics.",
      "We ask for your consent before sharing your iOS AI Viva data with Google for the purposes described in section 5. You may withdraw consent for future sharing at any time.",
      "We process certain communications, optional device permissions, marketing preferences, or optional profile information based on consent where required. You may withdraw consent where processing is based on consent.",
      "We may process limited records where necessary to comply with legal, tax, accounting, payment, regulatory, dispute, or safety obligations.",
    ],
  },
  {
    id: "ai-viva",
    title: "5. AI Viva and Google Gemini",
    body: [
      "AI Viva is optional. On iOS, before each new session, we ask whether you want to share data with Google, our third-party AI provider. Choose “Allow sharing and start” to proceed or “Don’t share” to return to setup. Declining leaves the rest of the app available. Allowing microphone access in iOS does not grant permission to share data with Google.",
      "On iOS, our servers send your first name, live microphone audio, selected practice case and exhibits, mode and examiner settings to Google Gemini Live. Gemini uses these to greet you, transcribe your answers and ask follow-up questions. If the connection drops, we send the conversation so far to Gemini Live to resume the session.",
      "On the website, we collect the name and email address you provide during setup. Gemini Live receives your name, audio, case and examiner settings for the conversation. If the website connects directly to Gemini Live, the session setup can also include your email address. We use account details to associate your attempt with your learning history.",
      "For questions about current clinical guidance, Gemini may use Google Search to check relevant information. Do not include identifiable patient details or confidential clinical information in your answers.",
      "To prepare your report, our servers send Google Gemini the questions and answers from your transcript, the practice case, its objectives and the marking criteria. Gemini uses this information to score your answers and generate feedback.",
      "AI Viva on iOS is audio-only. It does not access the camera, record video or collect, analyse, share or store face data. A profile photo you choose to upload is separate from AI Viva.",
      "On iOS, mute the microphone to pause sharing your voice. Use the back button and choose Leave to stop the session without requesting a report. You can review the disclosure under Profile > AI Viva Privacy and decline future sessions. Stopping a session does not undo processing that has already taken place.",
    ],
  },
  {
    title: "6. Third-Party Processors and Service Providers",
    body: [
      "We may use trusted processors and service providers to operate Urologics, including Firebase Authentication, Firestore, Firebase Admin SDK, Google Cloud, Google Cloud Storage, Cloudinary, Expo, Sentry or similar diagnostics services, Google Gemini Live and Google Gemini, payment providers, video providers, hosting providers, email providers, and notification services.",
      "These providers may process information only as needed to provide authentication, cloud database, storage, app hosting, diagnostics, push notifications, image hosting, video playback, payment support, AI Viva processing, email delivery, security, and support features.",
      "We require every third party that receives your personal information, including Google, to provide at least the same level of protection as this policy and the applicable Apple App Store Review Guidelines require. This includes limiting use to the agreed purposes, protecting confidentiality and securing the data.",
    ],
  },
  {
    title: "7. International Data Transfers",
    body: [
      "Urologics and its processors may store or process information in countries outside your country of residence, including countries outside the UK or European Economic Area.",
      "Where required, we use appropriate safeguards for international transfers, such as contractual protections, processor commitments, and technical and organisational security measures.",
      "By using Urologics, you understand that cloud services, AI services, hosting, support, and payment-related providers may process information internationally where necessary to deliver the service.",
    ],
  },
  {
    title: "8. Sharing of Information",
    body: [
      "We do not sell your personal information.",
      "Section 5 describes the data we share with Google for AI Viva. Separately, when you use AI-assisted plan search on the website, we send the text of your query to Google Gemini to identify topics and learning formats and return relevant plans. Avoid including personal or patient information in search terms.",
      "If you explicitly enable Share Refund Support Information in Profile > Apple Purchases, we may send Apple the relevant App Store transaction identifier, whether the purchase was delivered, and whether a sample was provided, to help Apple assess a refund request. This sharing is optional and can be turned off in the same screen. We do not infer or send course-usage percentages from time elapsed. Withdrawal stops future sharing; you may contact Apple at privacy.apple.com about information already shared with Apple.",
      "We may share information with service providers that help operate the app, comply with law, prevent fraud or abuse, process payments, provide support, or protect the rights and safety of Urologics and its users.",
    ],
  },
  {
    title: "9. Data Retention",
    body: [
      "Account and profile data is generally kept while your account remains active and for a reasonable period after closure where needed for legal, security, payment, audit, dispute, or operational reasons.",
      "Our live service holds the active conversation in memory and clears that session when the connection closes. We stream microphone audio for processing and do not save an audio recording in your learning history. A transcript may be sent again when you reconnect or used to generate a report.",
      "We store your completed viva attempt with your account ID, name and email, the case, mode, duration, score and feedback report. We use these records to show your history, track progress and calculate remaining viva minutes. Reports may refer to what you said. The iOS app also saves the latest report on your device for display.",
      "Google’s retention depends on the services used and the terms that apply. Google may log prompts to detect abuse. When Gemini uses Google Search, Google may keep search queries and associated context for up to three days to troubleshoot that feature.",
      "Learning data such as course progress, quiz attempts, mock attempts, bookmarks, viva attempts, and feedback reports may be retained while the account is active so that you can access progress history and learning records.",
      "Payment, invoice, support, fraud-prevention, security, and audit records may be retained for longer where required by law, accounting rules, tax obligations, dispute resolution, platform safety, or legitimate business records.",
      "Push notification tokens, device records, diagnostics, and temporary logs are retained only for as long as reasonably needed to operate, secure, debug, or improve the service.",
      "You can initiate account deletion inside the Urologics mobile app from Profile > Delete Account. If you cannot access the app, you may request deletion from the account deletion page or by contacting us. Some information may be retained where required for legal, security, payment, fraud-prevention, or audit reasons.",
    ],
  },
  {
    title: "10. EU and UK User Rights",
    body: [
      "Where EU or UK data protection law applies, you may have rights to request access to your personal data, correction of inaccurate data, deletion, restriction of processing, objection to certain processing, data portability, and withdrawal of consent where consent is the lawful basis.",
      "You can update some profile information in the app where supported and can disable push notifications, microphone access or photo permissions from your device settings.",
      `To request access, correction, deletion or a copy of your data, withdraw consent, object to processing or ask us to restrict it, email ${contactEmail} or use our Data Rights page.`,
      "We may need to verify your identity before acting on a data rights request, and some requests may be limited where retention is required for legal, payment, security, fraud-prevention, dispute, or audit reasons.",
    ],
  },
  {
    title: "11. Essential Cookies and Local Storage",
    body: [
      "The Urologics website and app may use essential cookies, local storage, authentication tokens, or similar technologies to keep users signed in, protect sessions, remember basic preferences, and operate secure platform features.",
      "We do not currently describe the use of separate marketing or advertising cookies on this website. If analytics, advertising pixels, or marketing cookies are added in the future, we will update this policy and, where required, provide appropriate cookie notice or consent controls.",
    ],
  },
  {
    title: "12. Children",
    body: [
      "Urologics is designed for medical professionals and candidates preparing for postgraduate urology exams. It is not intended for children under 13 years of age.",
    ],
  },
  {
    title: "13. Security",
    body: [
      "We use reasonable technical and organisational measures to protect information. However, no internet or mobile app service can be guaranteed to be completely secure.",
    ],
  },
  {
    title: "14. Changes to This Policy",
    body: [
      "We may update this Privacy Policy from time to time. The updated version will be posted on this page with a revised date.",
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-cyan-50 via-white to-white px-4 py-8 text-[#071014] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full border border-[#0f7896]/15 bg-white px-4 py-2 text-sm font-semibold text-[#0f7896] shadow-sm transition hover:border-[#0f7896]/35 hover:bg-cyan-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Urologics
        </Link>

        <section className="mt-10 rounded-[28px] border border-[#0f7896]/12 bg-white p-6 shadow-[0_24px_70px_rgba(15,120,150,0.12)] sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-[#0f7896]">
            Urologics
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#071014] sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-4 text-sm font-medium text-[#071014]/55">
            Last updated: December 19, 2026
          </p>
          <p className="mt-6 text-base leading-8 text-[#071014]/70">
            Urologics is an FRCS and postgraduate urology preparation platform
            providing app-based courses, videos, tests, mock exams, AI viva
            practice, feedback, and mentor-led preparation. This Privacy Policy
            explains how we collect, use, store, and protect information when
            you use our website, mobile app, and related services.
          </p>
          <a
            href="#ai-viva"
            className="mt-4 inline-block font-semibold text-[#0f7896] underline underline-offset-4"
          >
            How AI Viva shares data with Google Gemini
          </a>
        </section>

        <div className="mt-8 space-y-5">
          {sections.map((section) => (
            <section
              key={section.title}
              id={section.id}
              className="scroll-mt-6 rounded-[24px] border border-[#0f7896]/10 bg-white p-6 shadow-sm"
            >
              <h2 className="text-xl font-bold text-[#071014]">
                {section.title}
              </h2>
              <div className="mt-4 space-y-3">
                {section.body.map((item) => (
                  <p key={item} className="text-sm leading-7 text-[#071014]/70">
                    {item}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <section className="mt-8 rounded-[24px] border border-[#0f7896]/12 bg-[#0f7896] p-6 text-white shadow-[0_24px_70px_rgba(15,120,150,0.2)]">
          <h2 className="text-xl font-bold">Contact Us</h2>
          <p className="mt-3 text-sm leading-7 text-white/80">
            For privacy questions, data access, correction, or account deletion
            requests, contact Urologics at:
          </p>
          <div className="mt-4 flex flex-wrap gap-5 text-sm font-semibold underline underline-offset-4">
            <Link href="/data-rights">Data Rights</Link>
            <Link href="/account-deletion">Account Deletion</Link>
          </div>
          <a
            href={`mailto:${contactEmail}`}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#0f7896] transition hover:bg-cyan-50"
          >
            <Mail className="h-4 w-4" />
            {contactEmail}
          </a>
        </section>
      </div>
    </main>
  );
}
