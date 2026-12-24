import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookOpen,
  Bug,
  Building2,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileCode2,
  FileText,
  HelpCircle,
  Info,
  Mail,
  MessageSquareHeart,
  Scale,
  Send,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../../lib/api.ts';
import type { PublicRoute, UserProfile } from '../../../types/deepconnect.ts';

const SUPPORT_EMAIL = 'deepgroupshq@gmail.com';
const APP_VERSION = '2.6.0';
const BUILD_CHANNEL = 'Production · Web & Cloud Sync';

const FAQ_ITEMS = [
  {
    q: 'How does Deep Connect protect my private messages?',
    a: 'Direct and group conversations use Web Crypto AES-256-GCM message encryption paired with per-user RSA-OAEP-2048 identity keys. Your private key remains on your device and can be backed up using a passphrase-protected PBKDF2-SHA256 vault under Security Settings.',
  },
  {
    q: 'How does Google Sign-In work?',
    a: 'Deep Connect uses Firebase Authentication with Google Sign-In for fast, passwordless account creation and login without SMS delays or separate passwords.',
  },
  {
    q: 'What is the difference between deactivating and deleting my account?',
    a: 'Deactivating your account temporarily hides your active presence and revokes open sessions until you sign back in. Deleting your account permanently erases your profile, sessions, and stored records.',
  },
  {
    q: 'How do I sync my Settings & Privacy across devices?',
    a: 'Every setting change saves automatically to your Deep Connect account in PostgreSQL and mirrors to Firebase Cloud Firestore when signed in with Firebase Auth, keeping your theme, chat, notification, and accessibility preferences synchronized.',
  },
  {
    q: 'How can I contact the Deep Technologies support team?',
    a: `Use the Contact Support, Report a Problem, or Send Feedback forms right here, or email ${SUPPORT_EMAIL} directly.`,
  },
];

const OPEN_SOURCE_LICENSES = [
  { name: 'React & React DOM', version: '19.x', license: 'MIT License' },
  { name: 'Motion (Framer Motion)', version: '12.x', license: 'MIT License' },
  { name: 'Tailwind CSS', version: '4.x', license: 'MIT License' },
  { name: 'Lucide Icons', version: '0.5x', license: 'ISC License' },
  { name: 'Firebase Web SDK', version: '12.x', license: 'Apache-2.0 License' },
  { name: 'Drizzle ORM & PostgreSQL (pg)', version: '0.4x', license: 'Apache-2.0 / MIT' },
  { name: 'Express & WebSocket (ws)', version: '4.x / 8.x', license: 'MIT License' },
  { name: 'Three.js', version: '0.18x', license: 'MIT License' },
  { name: 'Zod', version: '4.x', license: 'MIT License' },
];

interface SupportSubpageProps {
  currentUser: UserProfile;
  highlightId?: string | null;
  onVisitPublicPage?: (route: PublicRoute) => void;
}

export const HelpSupportSubpage: React.FC<SupportSubpageProps> = ({
  currentUser,
  highlightId,
  onVisitPublicPage,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeForm, setActiveForm] = useState<'support' | 'bug_report' | 'feedback'>(
    highlightId === 'report-problem'
      ? 'bug_report'
      : highlightId === 'send-feedback'
        ? 'feedback'
        : 'support',
  );
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmittedNote(null);
    setSubmitError(null);
    try {
      const category = activeForm;
      const prefix =
        activeForm === 'bug_report'
          ? '[Problem Report] '
          : activeForm === 'feedback'
            ? '[Product Feedback] '
            : '[Support] ';
      const res = await apiFetch<{ message?: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: currentUser.displayName,
          email: currentUser.email,
          category,
          subject: `${prefix}${subject.trim()}`.slice(0, 140),
          message: message.trim(),
        }),
      });
      setSubmittedNote(
        res.message ||
          `Submitted successfully. Our team at ${SUPPORT_EMAIL} will review your request.`,
      );
      setSubject('');
      setMessage('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to send submission.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Help Center */}
      <section
        id="setting-help-center"
        className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
          highlightId === 'help-center' ? 'ring-2 ring-[#0866FF]' : ''
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0866FF]" />
              Help Center
            </h3>
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Guides, account recovery walkthroughs, and direct assistance from Deep Technologies.
            </p>
          </div>
          {onVisitPublicPage && (
            <button
              type="button"
              onClick={() => onVisitPublicPage('support')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#DFDDD5] dark:border-[#27272A] text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer whitespace-nowrap"
            >
              Open Full Help Center
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              title: 'Account & Sign-In',
              body: 'Google Sign-In, 2FA PINs, linked sessions, and account recovery.',
            },
            {
              title: 'Messaging & E2EE',
              body: 'End-to-end key backup, disappearing timers, and voice/video calling.',
            },
            {
              title: 'Direct Support Desk',
              body: SUPPORT_EMAIL,
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/70 dark:bg-[#18181D] p-4 space-y-1"
            >
              <p className="text-xs font-semibold text-[#111318] dark:text-white">
                {card.title}
              </p>
              <p className="text-xs text-[#525763] dark:text-[#A1A1AA] break-all">
                {card.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQs Accordion */}
      <section
        id="setting-faqs"
        className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4 ${
          highlightId === 'faqs' ? 'ring-2 ring-[#0866FF]' : ''
        }`}
      >
        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#6428E8]" />
          Frequently Asked Questions
        </h3>
        <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
          {FAQ_ITEMS.map((item, idx) => {
            const expanded = openFaq === idx;
            return (
              <div key={item.q} className="py-3 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenFaq(expanded ? null : idx)}
                  aria-expanded={expanded}
                  className="w-full flex items-center justify-between gap-3 text-left py-1 cursor-pointer"
                >
                  <span className="text-sm font-semibold text-[#111318] dark:text-white">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[#525763] dark:text-[#A1A1AA] transition-transform ${
                      expanded ? 'rotate-180 text-[#0866FF]' : ''
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: prefersReducedMotion ? 0.05 : 0.18 }}
                      className="overflow-hidden"
                    >
                      <p className="pt-2 text-xs text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* Contact Support / Report a Problem / Send Feedback */}
      <section
        id="setting-contact-support"
        className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-5 ${
          highlightId === 'contact-support' ||
          highlightId === 'report-problem' ||
          highlightId === 'send-feedback'
            ? 'ring-2 ring-[#0866FF]'
            : ''
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0866FF]" />
              Contact Support, Report & Feedback
            </h3>
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Official support desk:{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-semibold text-[#0866FF] dark:text-blue-400 hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-[#F4F3EF] dark:bg-[#18181D] p-1 border border-[#DFDDD5] dark:border-[#27272A] shrink-0">
            {[
              { id: 'support' as const, label: 'Contact Support', icon: Mail },
              { id: 'bug_report' as const, label: 'Report Problem', icon: Bug },
              { id: 'feedback' as const, label: 'Send Feedback', icon: MessageSquareHeart },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveForm(tab.id);
                    setSubmittedNote(null);
                    setSubmitError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    activeForm === tab.id
                      ? 'dc-accent-bg text-white shadow-xs'
                      : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {submittedNote && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{submittedNote}</span>
          </div>
        )}
        {submitError && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
              {activeForm === 'bug_report'
                ? 'Issue Summary'
                : activeForm === 'feedback'
                  ? 'Feedback Topic'
                  : 'Subject'}
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={
                activeForm === 'bug_report'
                  ? 'e.g., Video call audio dropped when switching tabs'
                  : activeForm === 'feedback'
                    ? 'e.g., Feature suggestion for Channels polls'
                    : 'e.g., Question about my Deep Connect account'
              }
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#111318] dark:text-slate-200">
              {activeForm === 'bug_report'
                ? 'Steps to reproduce & details'
                : activeForm === 'feedback'
                  ? 'Share your idea or experience'
                  : 'How can we help?'}
            </label>
            <textarea
              required
              rows={4}
              minLength={10}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include relevant details so Deep Technologies Support can assist quickly..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Submitting as <strong>{currentUser.displayName}</strong> ({currentUser.email})
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="dc-glow-btn dc-accent-bg inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting
                ? 'Sending...'
                : activeForm === 'bug_report'
                  ? 'Submit Problem Report'
                  : activeForm === 'feedback'
                    ? 'Send Feedback'
                    : 'Send Support Request'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

interface AboutSubpageProps {
  highlightId?: string | null;
  onVisitPublicPage?: (route: PublicRoute) => void;
}

export const AboutDeepConnectSubpage: React.FC<AboutSubpageProps> = ({
  highlightId,
  onVisitPublicPage,
}) => {
  const [expandedDoc, setExpandedDoc] = useState<'guidelines' | 'licenses' | null>(
    highlightId === 'open-source-licenses'
      ? 'licenses'
      : highlightId === 'community-guidelines'
        ? 'guidelines'
        : null,
  );

  return (
    <div className="space-y-6">
      {/* App Version & Brand Card */}
      <section
        id="setting-app-version"
        className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-gradient-to-br from-[#07152F] via-[#0B1E44] to-[#1A1240] text-white p-6 space-y-4 ${
          highlightId === 'app-version' || highlightId === 'about-us'
            ? 'ring-2 ring-[#0866FF]'
            : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-200">
              <Sparkles className="w-4 h-4 text-[#60A5FA]" />
              Deep Technologies · A Division of Deep Groups
            </div>
            <h3 className="font-display text-xl font-bold tracking-tight">
              Deep Connect
            </h3>
            <p className="text-xs text-slate-300">
              One App. Every Connection. Unified social discovery, end-to-end encrypted messaging, live WebRTC calling, Gemini AI Studio, 3D maps, and spatial experiences.
            </p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3 text-right shrink-0">
            <p className="font-mono text-sm font-bold text-white tabular-nums">
              v{APP_VERSION}
            </p>
            <p className="text-[11px] text-blue-200">{BUILD_CHANNEL}</p>
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
          <span>
            Support & Governance:{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-semibold text-white hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
          </span>
          <span>© 2026 Deep Technologies · A Division of Deep Groups. All rights reserved.</span>
        </div>
      </section>

      {/* About Us, Privacy Policy, Terms & Conditions */}
      <section className="dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
        <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#0866FF]" />
          Company & Legal Documentation
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              id: 'about-us',
              title: 'About Us',
              desc: 'Learn about Deep Connect, Deep Technologies, and our mission under Deep Groups.',
              route: 'about' as PublicRoute,
              icon: Info,
            },
            {
              id: 'privacy-policy',
              title: 'Privacy Policy',
              desc: 'How we protect your personal data, E2EE keys, and privacy rights.',
              route: 'privacy' as PublicRoute,
              icon: Shield,
            },
            {
              id: 'terms-conditions',
              title: 'Terms and Conditions',
              desc: 'Platform terms of use, user responsibilities, and service standards.',
              route: 'terms' as PublicRoute,
              icon: Scale,
            },
            {
              id: 'contact',
              title: 'Official Contact Desk',
              desc: `Reach Deep Technologies directly at ${SUPPORT_EMAIL}.`,
              route: 'contact' as PublicRoute,
              icon: FileText,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onVisitPublicPage?.(item.route)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  highlightId === item.id
                    ? 'border-[#0866FF] bg-[#0866FF]/5'
                    : 'border-[#DFDDD5] dark:border-[#27272A] hover:border-[#0866FF]/60 hover:bg-[#F4F3EF]/60 dark:hover:bg-[#18181D]'
                }`}
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#111318] dark:text-white flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#0866FF]" />
                    {item.title}
                  </p>
                  <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                    {item.desc}
                  </p>
                </div>
                <ExternalLink className="w-4 h-4 shrink-0 text-[#525763] dark:text-[#A1A1AA] mt-0.5" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Community Guidelines */}
      <section
        id="setting-community-guidelines"
        className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-3 ${
          highlightId === 'community-guidelines' ? 'ring-2 ring-[#0866FF]' : ''
        }`}
      >
        <button
          type="button"
          onClick={() =>
            setExpandedDoc(expandedDoc === 'guidelines' ? null : 'guidelines')
          }
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="space-y-0.5">
            <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#6428E8]" />
              Community Guidelines
            </h3>
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Standards for respectful communication, authentic identity, and safety across Communities and Channels.
            </p>
          </div>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-[#525763] transition-transform ${
              expandedDoc === 'guidelines' ? 'rotate-180 text-[#0866FF]' : ''
            }`}
          />
        </button>

        {expandedDoc === 'guidelines' && (
          <ul className="pt-3 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-2 text-xs text-[#525763] dark:text-[#A1A1AA] list-disc pl-5">
            <li>Treat every member with respect — harassment, hate speech, and targeted abuse are prohibited.</li>
            <li>Protect privacy: never share private conversations, phone numbers, or personal locations without consent.</li>
            <li>Keep Communities and Channels free of spam, phishing links, and impersonation.</li>
            <li>Use in-app Report and Block controls or contact {SUPPORT_EMAIL} to escalate urgent safety issues.</li>
          </ul>
        )}
      </section>

      {/* Open Source Licenses */}
      <section
        id="setting-open-source-licenses"
        className={`dc-glow-card rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-3 ${
          highlightId === 'open-source-licenses' ? 'ring-2 ring-[#0866FF]' : ''
        }`}
      >
        <button
          type="button"
          onClick={() =>
            setExpandedDoc(expandedDoc === 'licenses' ? null : 'licenses')
          }
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="space-y-0.5">
            <h3 className="font-display text-base font-bold text-[#111318] dark:text-white flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#0866FF]" />
              Open Source Licenses
            </h3>
            <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
              Third-party open-source packages powering Deep Connect.
            </p>
          </div>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-[#525763] transition-transform ${
              expandedDoc === 'licenses' ? 'rotate-180 text-[#0866FF]' : ''
            }`}
          />
        </button>

        {expandedDoc === 'licenses' && (
          <div className="pt-3 border-t border-[#DFDDD5]/70 dark:border-[#27272A] divide-y divide-[#DFDDD5]/50 dark:divide-[#27272A]">
            {OPEN_SOURCE_LICENSES.map((pkg) => (
              <div
                key={pkg.name}
                className="py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#111318] dark:text-white">
                    {pkg.name}
                  </span>{' '}
                  <span className="font-mono text-[#525763] dark:text-[#A1A1AA]">
                    {pkg.version}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#0866FF] dark:text-blue-400">
                  {pkg.license}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
