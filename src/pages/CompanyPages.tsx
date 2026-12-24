import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Mail,
  MapPin,
  Search,
  Shield,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { PublicRoute } from '../types/deepconnect.ts';

interface CompanyPagesProps {
  page: 'about' | 'contact' | 'privacy' | 'terms' | 'support';
  onNavigate: (route: PublicRoute) => void;
}

const FAQ_ITEMS = [
  {
    q: 'How do I verify my email address after signing up?',
    a: 'When you register with email and password, Deep Connect generates a 6-digit verification code valid for 30 minutes. Enter it directly in your workspace verification banner or under Profile & Security settings to mark your account verified.',
  },
  {
    q: 'Can I create group conversations and manage members?',
    a: 'Yes. Open the Messages view in your workspace, select "New Group", enter a group title and description, and add verified contacts. Group owners and admins can edit group details and add or remove members at any time.',
  },
  {
    q: 'How are shared images and documents protected?',
    a: 'Attachments are stored outside public static routes and served through an authenticated endpoint that checks your active session and verifies you are a member of the conversation before delivering the file.',
  },
  {
    q: 'How do I block a user or report inappropriate behavior?',
    a: 'Open any direct conversation or contact profile and select Block User or Report. Blocked users can no longer message you, and reports are routed directly to authorized administrators for moderation.',
  },
  {
    q: 'How do I permanently delete my Deep Connect account?',
    a: 'Navigate to Security & Privacy inside your workspace, scroll to Account Deletion, confirm your password (if set), type DELETE, and confirm. Your user record, memberships, notifications, and tokens are permanently removed.',
  },
];

export const CompanyPages: React.FC<CompanyPagesProps> = ({
  page,
  onNavigate,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'general' | 'support' | 'enterprise' | 'security'>(
    page === 'support' ? 'support' : 'general',
  );
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [faqSearch, setFaqSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await apiFetch(
        '/api/contact',
        {
          method: 'POST',
          body: JSON.stringify({ name, email, subject, category, message }),
        },
        { requireAuth: false },
      );
      setSubmitted(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  if (page === 'about') {
    return (
      <div className="bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] py-16 lg:py-24 transition-colors">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          <div className="space-y-4">
            <p className="text-xs font-semibold text-[#4338CA] tracking-wide">
              About Deep Connect
            </p>
            <h1
              className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#111318] dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              Communication infrastructure engineered with discipline
            </h1>
            <p className="text-lg text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
              Deep Connect is developed by <strong>Deep Technologies</strong>, the software engineering division of <strong>Deep Groups</strong>. Our mission is to deliver clear, dependable communication software that respects user privacy and organizational governance.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-6 border-t border-[#DFDDD5] dark:border-[#27272A]">
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                Connect
              </h2>
              <p className="text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                Find colleagues and contacts through a clean, verified directory with real-time presence awareness and straightforward onboarding.
              </p>
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                Communicate
              </h2>
              <p className="text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                Exchange private messages, images, and documents in real time with durable PostgreSQL message history and transparent read receipts.
              </p>
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
                Collaborate
              </h2>
              <p className="text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                Organize cross-functional teams into structured group channels supported by clear member roles, notifications, and moderation workflows.
              </p>
            </div>
          </div>

          <div className="p-8 rounded-xl bg-[#EAE8E1]/60 dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A] space-y-4">
            <h2 className="font-display text-xl font-bold text-[#111318] dark:text-white">
              About Deep Technologies & Deep Groups
            </h2>
            <p className="text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
              Deep Groups operates focused technology initiatives dedicated to reliable digital infrastructure. Within Deep Groups, Deep Technologies designs, builds, and maintains production communication systems—prioritizing security boundaries, clean software architecture, and accessible human-centered interfaces over bloated feature checklists.
            </p>
            <div className="pt-2 flex flex-wrap gap-4">
              <button
                type="button"
                onClick={() => onNavigate('signup')}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111115] hover:bg-[#17284A] rounded-lg transition-colors cursor-pointer"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="px-5 py-2.5 text-sm font-semibold text-[#111318] dark:text-white border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white hover:bg-white rounded-lg transition-colors cursor-pointer"
              >
                Contact Our Team
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (page === 'contact') {
    return (
      <div className="bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] py-16 lg:py-24 transition-colors">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#4338CA] tracking-wide">
                  Contact Us
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white">
                  Get in touch with Deep Technologies
                </h1>
                <p className="text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
                  Have questions about Deep Connect, enterprise deployment, or security governance? Send us a message directly and our team will follow up.
                </p>
              </div>

              <div className="space-y-4 pt-4 border-t border-[#DFDDD5] dark:border-[#27272A] text-sm text-[#525763] dark:text-[#A1A1AA]">
                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-[#0866FF] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-[#111318] dark:text-white">Support & Security</p>
                    <p>
                      Support:{' '}
                      <a
                        href="mailto:deepgroupshq@gmail.com"
                        className="text-[#0866FF] dark:text-[#60A5FA] hover:underline font-medium"
                      >
                        deepgroupshq@gmail.com
                      </a>
                    </p>
                    <p>
                      Security:{' '}
                      <a
                        href="mailto:deepgroupshq@gmail.com"
                        className="text-[#0866FF] dark:text-[#60A5FA] hover:underline font-medium"
                      >
                        deepgroupshq@gmail.com
                      </a>
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#0866FF] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#111318] dark:text-white">Organization</p>
                    <p>Deep Technologies — A Division of Deep Groups</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-7 sm:p-8">
                {submitted ? (
                  <div className="py-8 text-center space-y-4">
                    <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
                    <h2 className="font-display text-xl font-bold text-[#111318] dark:text-white">
                      Message received
                    </h2>
                    <p className="text-sm text-[#525763] dark:text-[#A1A1AA] max-w-md mx-auto">
                      Your inquiry has been logged in our system. An authorized member of Deep Technologies will review and respond to your email.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubmitted(false)}
                      className="px-4 py-2 text-sm font-semibold text-white bg-[#111115] rounded-lg cursor-pointer"
                    >
                      Send Another Inquiry
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleInquirySubmit} className="space-y-4">
                    {formError && (
                      <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
                        {formError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="c-name" className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                          Full name
                        </label>
                        <input
                          id="c-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your name"
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="c-email" className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                          Work or personal email
                        </label>
                        <input
                          id="c-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@domain.com"
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="c-cat" className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                          Topic
                        </label>
                        <select
                          id="c-cat"
                          value={category}
                          onChange={(e) =>
                            setCategory(
                              e.target.value as 'general' | 'support' | 'enterprise' | 'security',
                            )
                          }
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#18181D] text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                        >
                          <option value="general">General Inquiry</option>
                          <option value="support">Technical Support</option>
                          <option value="enterprise">Enterprise & Teams</option>
                          <option value="security">Security & Privacy</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="c-subject" className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                          Subject
                        </label>
                        <input
                          id="c-subject"
                          type="text"
                          required
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                          placeholder="How can we help?"
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="c-msg" className="block text-xs font-medium text-[#111318] dark:text-[#E4E4E7]">
                        Message
                      </label>
                      <textarea
                        id="c-msg"
                        rows={5}
                        required
                        minLength={10}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Share the details of your question or request..."
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-6 py-2.5 text-sm font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? 'Sending...' : 'Submit Inquiry'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (page === 'privacy') {
    return (
      <div className="bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] py-16 lg:py-24 transition-colors">
        <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-3 border-b border-[#DFDDD5] dark:border-[#27272A] pb-6">
            <p className="text-xs font-semibold text-[#4338CA] tracking-wide">
              Legal & Privacy
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white">
              Privacy Policy
            </h1>
            <p className="text-xs text-slate-500">
              Effective Date: December 2026 · Deep Technologies, a division of Deep Groups
            </p>
          </div>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              1. Information We Collect
            </h2>
            <p>
              When you register for Deep Connect, we store the profile details you provide (email address, display name, username, optional bio, and avatar image), authentication metadata, your conversation memberships, messages, and files you intentionally upload to share with other participants.
            </p>
          </section>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              2. How We Protect Your Data
            </h2>
            <p>
              Passwords are salted and hashed server-side using scrypt and are never stored in plaintext. Private messages and attachments are accessible only to verified members of the respective conversation. Administrative endpoints enforce server-side role verification.
            </p>
          </section>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              3. User Privacy Controls
            </h2>
            <p>
              Inside your Deep Connect workspace settings, you may disable online status sharing, disable read receipts, restrict direct messaging preferences, manage notification channels, block specific users, or submit safety reports.
            </p>
          </section>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              4. Data Retention & Account Deletion
            </h2>
            <p>
              You may permanently delete your account at any time from Security & Privacy settings. Deleting your account removes your user profile, authentication tokens, notifications, block lists, and conversation memberships from our PostgreSQL database.
            </p>
          </section>
        </article>
      </div>
    );
  }

  if (page === 'terms') {
    return (
      <div className="bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] py-16 lg:py-24 transition-colors">
        <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-3 border-b border-[#DFDDD5] dark:border-[#27272A] pb-6">
            <p className="text-xs font-semibold text-[#4338CA] tracking-wide">
              Legal & Governance
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white">
              Terms and Conditions
            </h1>
            <p className="text-xs text-slate-500">
              Effective Date: December 2026 · Deep Technologies, a division of Deep Groups
            </p>
          </div>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              1. Acceptance of Terms
            </h2>
            <p>
              By creating an account or accessing Deep Connect, you agree to these Terms and Conditions issued by Deep Technologies, a division of Deep Groups.
            </p>
          </section>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              2. Account Security & Responsibility
            </h2>
            <p>
              You are responsible for safeguarding your account credentials and ensuring your registered email remains accurate. Accounts must not impersonate others or attempt unauthorized access to private conversations or administrative panels.
            </p>
          </section>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              3. Acceptable Use & Moderation
            </h2>
            <p>
              Harassment, spam, malicious file uploads, and unlawful content are strictly prohibited. Users can report violations directly within the platform. Authorized Deep Connect administrators reserve the right to review reports and suspend accounts that breach these standards.
            </p>
          </section>

          <section className="space-y-3 text-sm sm:text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <h2 className="font-display text-lg font-bold text-[#111318] dark:text-white">
              4. Service Availability
            </h2>
            <p>
              Deep Technologies strives for dependable uptime and real-time performance, while maintaining the right to perform scheduled maintenance and security updates.
            </p>
          </section>
        </article>
      </div>
    );
  }

  // Help & Support Page (including Setup & Deployment documentation)
  const filteredFaq = FAQ_ITEMS.filter(
    (item) =>
      !faqSearch.trim() ||
      item.q.toLowerCase().includes(faqSearch.toLowerCase()) ||
      item.a.toLowerCase().includes(faqSearch.toLowerCase()),
  );

  return (
    <div className="bg-[#F4F3EF] dark:bg-[#09090B] text-[#111318] dark:text-[#F4F4F5] py-16 lg:py-24 transition-colors">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold text-[#4338CA] tracking-wide">
            Help & Support
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-white">
            Support center and platform documentation
          </h1>
          <p className="text-base text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            Find answers to common account, messaging, and privacy questions, review deployment configuration, or submit a support request.
          </p>
        </div>

        {/* Searchable FAQ */}
        <div className="space-y-5">
          <div className="relative max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={faqSearch}
              onChange={(e) => setFaqSearch(e.target.value)}
              placeholder="Search help articles..."
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
            />
          </div>

          <div className="divide-y divide-[#DFDDD5] dark:divide-[#27272A] border border-[#DFDDD5] dark:border-[#27272A] rounded-xl bg-[#FFFFFF] dark:bg-[#111115]">
            {filteredFaq.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No matching help articles found. Use the support form below to contact our team directly.
              </div>
            ) : (
              filteredFaq.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
                    >
                      <span className="font-display font-semibold text-sm sm:text-base text-[#111318] dark:text-white">
                        {item.q}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                          transition={{ duration: prefersReducedMotion ? 0.1 : 0.2 }}
                          className="px-6 pb-5 text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed"
                        >
                          {item.a}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Setup & Deployment Reference */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#EAE8E1]/60 dark:bg-[#18181D] p-7 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#4338CA]" />
            <h2 className="font-display text-xl font-bold text-[#111318] dark:text-white">
              Architecture & Deployment Guide
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-[#525763] dark:text-[#A1A1AA] leading-relaxed">
            <div className="space-y-2">
              <h3 className="font-semibold text-[#111318] dark:text-white">1. Environment & Database</h3>
              <p>
                Deep Connect connects to PostgreSQL via structured environment variables (<code className="font-mono text-xs text-[#111318] dark:text-white">SQL_HOST</code>, <code className="font-mono text-xs text-[#111318] dark:text-white">SQL_USER</code>, <code className="font-mono text-xs text-[#111318] dark:text-white">SQL_PASSWORD</code>, <code className="font-mono text-xs text-[#111318] dark:text-white">SQL_DB_NAME</code>) using Drizzle ORM. All secrets remain strictly on the server.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold text-[#111318] dark:text-white">2. Authentication & Admin Access</h3>
              <p>
                Supports both Email/Password accounts (scrypt salted hashes + verification codes) and Google Sign-In via Firebase Auth. Configure optional <code className="font-mono text-xs text-[#111318] dark:text-white">ADMIN_EMAILS</code> in environment secrets to grant administrator access.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold text-[#111318] dark:text-white">3. Real-Time WebSockets & Storage</h3>
              <p>
                Live messaging, presence, typing indicators, and notifications run over authenticated WebSockets (<code className="font-mono text-xs text-[#111318] dark:text-white">/ws</code>) on the same HTTP server port. Shared attachments are validated by MIME type and member access policy.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold text-[#111318] dark:text-white">4. Production Build</h3>
              <p>
                Run <code className="font-mono text-xs text-[#111318] dark:text-white">npm run build</code> to bundle the React client and <code className="font-mono text-xs text-[#111318] dark:text-white">npm start</code> (running <code className="font-mono text-xs text-[#111318] dark:text-white">tsx server.ts</code>) to serve both the SPA and Express/WebSocket APIs.
              </p>
            </div>
          </div>
        </div>

        {/* Support Ticket Form */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF] dark:bg-[#111115] p-7 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <HelpCircle className="w-5 h-5 text-[#0866FF] dark:text-[#60A5FA]" />
              <h2 className="font-display text-xl font-bold text-[#111318] dark:text-white">
                Still need assistance? Submit a support request
              </h2>
            </div>
            <a
              href="mailto:deepgroupshq@gmail.com"
              className="text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline"
            >
              Email deepgroupshq@gmail.com
            </a>
          </div>

          {submitted ? (
            <div className="p-5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between gap-4">
              <span>Your support ticket has been logged. Our team will respond via email.</span>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                New ticket
              </button>
            </div>
          ) : (
            <form onSubmit={handleInquirySubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {formError && (
                <div className="sm:col-span-2 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
                  {formError}
                </div>
              )}
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
              />
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your issue"
                className="sm:col-span-2 px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
              />
              <textarea
                rows={4}
                required
                minLength={10}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe what happened or what you need help with..."
                className="sm:col-span-2 px-3.5 py-2.5 text-sm rounded-lg border border-[#DFDDD5] dark:border-[#27272A] dark:bg-[#18181D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
              />
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111115] hover:bg-[#17284A] rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit Support Request'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
