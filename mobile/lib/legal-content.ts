/**
 * In-app Terms of Service and Privacy Policy content.
 * Mirrors web/src/app/terms/page.tsx and web/src/app/privacy/page.tsx —
 * keep the wording in sync when the web pages change.
 *
 * `route` values starting with '/' navigate in-app; 'mailto:' and 'https:'
 * are opened externally (email / third-party links only — never site pages).
 */
export type LegalRun = { text: string; bold?: boolean; route?: string };

export type LegalBlock =
  | { type: 'p'; runs: LegalRun[] }
  | { type: 'ul'; items: LegalRun[][] };

export type LegalSection = { heading: string; blocks: LegalBlock[] };

export type LegalDoc = {
  title: string;
  intro: LegalRun[];
  sections: LegalSection[];
};

const p = (...runs: LegalRun[]): LegalBlock => ({ type: 'p', runs });
const ul = (...items: LegalRun[][]): LegalBlock => ({ type: 'ul', items });

export const TERMS_DOC: LegalDoc = {
  title: 'Terms of Service',
  intro: [
    {
      text: 'Welcome to Digit Properties. By accessing or using our website, mobile applications, or services (collectively, the "Platform"), you agree to be bound by these Terms of Service ("Terms"). Please read them carefully.',
    },
  ],
  sections: [
    {
      heading: '1. Acceptance of Terms',
      blocks: [
        p(
          {
            text: 'By creating an account, signing in (including via third-party providers such as Google, Facebook, or Apple), or otherwise using the Platform, you confirm that you have read, understood, and agree to these Terms and our ',
          },
          { text: 'Privacy Policy', route: '/legal/privacy' },
          {
            text: '. If you do not agree, you must not use the Platform. We may update these Terms from time to time; continued use after changes constitutes acceptance of the revised Terms.',
          }
        ),
      ],
    },
    {
      heading: '2. Eligibility',
      blocks: [
        p({
          text: 'You must be at least 18 years old and have the legal capacity to enter into binding contracts to use the Platform. By using the Platform, you represent that you meet these requirements. The Platform is intended for use in Nigeria; use from other jurisdictions is at your own risk.',
        }),
      ],
    },
    {
      heading: '3. Account Registration and Security',
      blocks: [
        p({
          text: 'You may register using email and password or through a supported social login provider. You are responsible for maintaining the confidentiality of your credentials and for all activity under your account. You must provide accurate and complete information and notify us promptly of any unauthorized use. We may suspend or terminate accounts that violate these Terms or for other legitimate reasons.',
        }),
      ],
    },
    {
      heading: '4. Use of the Platform',
      blocks: [
        p({
          text: 'The Platform allows users to browse, list, and inquire about properties (sale and rent), and to access verification and communication features subject to your verification status. You agree to use the Platform only for lawful purposes and in accordance with these Terms. You must not:',
        }),
        ul(
          [{ text: 'Post false, misleading, or fraudulent content, including fake listings or impersonation;' }],
          [{ text: 'Harass, abuse, or harm other users or our staff;' }],
          [
            {
              text: 'Scrape, automate access, or attempt to circumvent technical or access controls without permission;',
            },
          ],
          [{ text: 'Use the Platform for any illegal or unauthorized purpose;' }],
          [{ text: 'Violate any applicable laws or regulations in Nigeria or your jurisdiction.' }]
        ),
      ],
    },
    {
      heading: '5. Listings and Content',
      blocks: [
        p({
          text: 'If you list properties, you are responsible for the accuracy, legality, and ownership of your listings. You grant us a non-exclusive, royalty-free licence to use, display, and distribute your content in connection with the Platform. We do not guarantee the accuracy of user-generated content and are not responsible for transactions between users. Listing limits and features may depend on your account type and subscription.',
        }),
      ],
    },
    {
      heading: '6. Verification and Identity',
      blocks: [
        p({
          text: 'We may offer identity and liveness verification, phone verification, and role upgrades (e.g. Verified Individual, Registered Agent, Registered Developer). Verification is subject to our verification policies and approval. You agree to provide accurate documents and information and to comply with our verification requirements. We may use third-party services and store verification-related data as described in our Privacy Policy.',
        }),
      ],
    },
    {
      heading: '7. Payments and Fees',
      blocks: [
        p({
          text: 'Where you make payments (e.g. for listing boosts, subscriptions, or ads), you agree to pay all applicable fees and taxes. Payment terms, refunds, and pricing are as displayed at the time of purchase or in separate agreements. We may use third-party payment processors; your payment data may be processed according to their policies and ours.',
        }),
      ],
    },
    {
      heading: '8. Intellectual Property',
      blocks: [
        p({
          text: 'The Platform, including its design, text, graphics, logos, and software (excluding your content), is owned by or licensed to us and is protected by copyright and other intellectual property laws. You may not copy, modify, or create derivative works without our prior written consent.',
        }),
      ],
    },
    {
      heading: '9. Disclaimers',
      blocks: [
        p({
          text: 'The Platform is provided "as is" and "as available." We do not warrant that the Platform will be uninterrupted, error-free, or free of harmful components. We are not liable for the conduct of users or the quality, safety, or legality of listings. Property transactions are between users; we are not a party to such transactions unless otherwise stated.',
        }),
      ],
    },
    {
      heading: '10. Limitation of Liability',
      blocks: [
        p({
          text: 'To the fullest extent permitted by law, Digit Properties and its affiliates, directors, employees, and agents shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or for loss of profits, data, or goodwill, arising from your use of or inability to use the Platform. Our total liability for any claim shall not exceed the amount you paid us in the twelve (12) months preceding the claim, or one hundred thousand Naira (NGN 100,000), whichever is less.',
        }),
      ],
    },
    {
      heading: '11. Indemnity',
      blocks: [
        p({
          text: 'You agree to indemnify and hold harmless Digit Properties, its affiliates, and their respective officers, directors, employees, and agents from and against any claims, damages, losses, and expenses (including reasonable legal fees) arising from your use of the Platform, your content, your breach of these Terms, or your violation of any law or third-party rights.',
        }),
      ],
    },
    {
      heading: '12. Termination',
      blocks: [
        p({
          text: 'We may suspend or terminate your account and access to the Platform at any time, with or without notice, for breach of these Terms or for any other reason. You may close your account at any time through your account settings or by contacting us. Provisions that by their nature should survive (including disclaimers, limitation of liability, and indemnity) will survive termination.',
        }),
      ],
    },
    {
      heading: '13. Governing Law and Disputes',
      blocks: [
        p({
          text: 'These Terms are governed by the laws of the Federal Republic of Nigeria. Any dispute arising out of or in connection with these Terms or the Platform shall first be attempted to be resolved by good-faith negotiation. If unresolved, disputes may be submitted to the courts of Nigeria.',
        }),
      ],
    },
    {
      heading: '14. Contact',
      blocks: [
        p(
          { text: 'For questions about these Terms, please contact us via our ' },
          { text: 'Contact', route: '/support' },
          { text: ' page or the contact details published on the Platform.' }
        ),
      ],
    },
  ],
};

export const PRIVACY_DOC: LegalDoc = {
  title: 'Privacy Policy',
  intro: [
    {
      text: 'Digit Properties ("we," "us," or "our") is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our website, mobile applications, and services (the "Platform"). By using the Platform, you consent to the practices described below.',
    },
  ],
  sections: [
    {
      heading: '1. Information We Collect',
      blocks: [
        p({ text: 'We may collect the following categories of information:' }),
        ul(
          [
            { text: 'Account and profile data: ', bold: true },
            {
              text: 'name, email address, phone number, profile photo, date of birth, address, and company position (where applicable) when you register or update your profile.',
            },
          ],
          [
            { text: 'Identity and verification data: ', bold: true },
            {
              text: 'images of identity documents, liveness (face) verification images, and related data you provide for verification purposes.',
            },
          ],
          [
            { text: 'Listing and activity data: ', bold: true },
            {
              text: 'property listings you create, search and filter preferences, favorites, views, likes, and communication related to listings.',
            },
          ],
          [
            { text: 'Payment data: ', bold: true },
            {
              text: 'billing information and transaction history; payment card details are processed by third-party payment providers and we do not store full card numbers.',
            },
          ],
          [
            { text: 'Technical and usage data: ', bold: true },
            {
              text: 'IP address, device type, browser type, log data, and how you interact with the Platform.',
            },
          ],
          [
            { text: 'Cookies and similar technologies: ', bold: true },
            {
              text: 'we use cookies and similar technologies for session management, preferences, and analytics as described in this policy.',
            },
          ]
        ),
      ],
    },
    {
      heading: '2. How We Use Your Information',
      blocks: [
        p({ text: 'We use the information we collect to:' }),
        ul(
          [{ text: 'Provide, operate, and improve the Platform;' }],
          [{ text: 'Create and manage your account and authenticate you (including via social login);' }],
          [{ text: 'Process verification (identity, liveness, phone) and role upgrades;' }],
          [
            {
              text: 'Display and promote listings, and connect users (e.g. contact details to verified users);',
            },
          ],
          [{ text: 'Process payments and send transactional communications;' }],
          [{ text: 'Send service-related and marketing communications (where you have agreed);' }],
          [{ text: 'Detect and prevent fraud, abuse, and security incidents;' }],
          [{ text: 'Comply with legal obligations and enforce our Terms of Service;' }],
          [{ text: 'Analyse usage to improve our services and user experience.' }]
        ),
      ],
    },
    {
      heading: '3. Legal Basis for Processing',
      blocks: [
        p({
          text: 'We process your data where necessary for the performance of our contract with you (e.g. providing the Platform), for our legitimate interests (e.g. security, analytics, improving services), to comply with legal obligations, or with your consent where required (e.g. marketing, certain cookies). You may withdraw consent where applicable without affecting the lawfulness of processing based on consent before its withdrawal.',
        }),
      ],
    },
    {
      heading: '4. Sharing and Disclosure',
      blocks: [
        p({ text: 'We may share your information with:' }),
        ul(
          [
            { text: 'Other users: ', bold: true },
            {
              text: 'as needed for the Platform (e.g. your name and contact details to verified users who inquire about your listings);',
            },
          ],
          [
            { text: 'Service providers: ', bold: true },
            {
              text: 'hosting, email, SMS/WhatsApp (e.g. Twilio), payment processors (e.g. Paystack, Flutterwave), cloud storage (e.g. Cloudinary), and analytics providers, under contractual obligations to protect your data;',
            },
          ],
          [
            { text: 'Verification and security: ', bold: true },
            { text: 'third-party verification or identity services where used;' },
          ],
          [
            { text: 'Legal and safety: ', bold: true },
            {
              text: 'law enforcement, regulators, or others when required by law or to protect our rights and safety;',
            },
          ],
          [
            { text: 'Business transfers: ', bold: true },
            {
              text: 'in connection with a merger, sale, or acquisition, subject to the same privacy commitments.',
            },
          ]
        ),
        p({
          text: 'We do not sell your personal information to third parties for their marketing purposes.',
        }),
      ],
    },
    {
      heading: '5. Data Retention',
      blocks: [
        p({
          text: 'We retain your information for as long as your account is active or as needed to provide you services, and thereafter as necessary to comply with legal obligations, resolve disputes, and enforce our agreements. Verification-related data may be retained in accordance with our verification and compliance requirements. You may request deletion of your account and associated data subject to applicable law.',
        }),
      ],
    },
    {
      heading: '6. Security',
      blocks: [
        p({
          text: 'We implement appropriate technical and organisational measures to protect your data against unauthorised access, alteration, disclosure, or destruction. These include encryption in transit and at rest where applicable, access controls, and secure development practices. No method of transmission or storage is completely secure; you provide information at your own risk.',
        }),
      ],
    },
    {
      heading: '7. Your Rights',
      blocks: [
        p({
          text: 'Depending on applicable law (including Nigerian Data Protection Regulation where relevant), you may have the right to:',
        }),
        ul(
          [{ text: 'Access and receive a copy of your personal data;' }],
          [{ text: 'Correct or update inaccurate data;' }],
          [{ text: 'Request deletion of your data;' }],
          [{ text: 'Object to or restrict certain processing;' }],
          [{ text: 'Data portability where applicable;' }],
          [{ text: 'Withdraw consent where processing is consent-based;' }],
          [{ text: 'Lodge a complaint with a supervisory authority.' }]
        ),
        p(
          { text: 'To exercise these rights, contact us via our ' },
          { text: 'Contact', route: '/support' },
          { text: ' page. We will respond in accordance with applicable law.' }
        ),
      ],
    },
    {
      heading: '8. Cookies and Tracking',
      blocks: [
        p({
          text: "We use cookies and similar technologies for essential operations (e.g. session management), preferences, and to understand how the Platform is used. You can control cookies through your browser settings; disabling certain cookies may affect functionality. We may use analytics services that collect data about your use of the Platform; you may be able to opt out via your device or browser settings or the service provider's tools.",
        }),
      ],
    },
    {
      heading: '9. Advertising and Third-Party Partners',
      blocks: [
        p(
          { text: 'We use third-party advertising partners, including ' },
          { text: 'Google AdSense', bold: true },
          {
            text: ', to display advertisements on the Platform. These partners may use cookies, web beacons, IP addresses, and similar technologies to serve ads, measure ad performance, and prevent fraud.',
          }
        ),
        p(
          {
            text: "Google, as a third-party vendor, uses cookies to serve ads on our site. Google's use of advertising cookies enables it and its partners to serve ads based on your visit to this and other sites on the Internet. You may opt out of personalized advertising by visiting ",
          },
          { text: 'Google Ads Settings', route: 'https://www.google.com/settings/ads' },
          {
            text: '. For more information on how Google uses data when you use our partners\u2019 sites or apps, see ',
          },
          {
            text: "How Google uses data when you use our partners' sites or apps",
            route: 'https://policies.google.com/technologies/partner-sites',
          },
          { text: '.' }
        ),
        p(
          {
            text: "Third-party ad networks may collect information about your visits to this and other websites to provide relevant advertisements. We do not control these third parties' data practices; please review their privacy policies. Our contact email for privacy questions is ",
          },
          { text: 'contact@digitproperties.com', route: 'mailto:contact@digitproperties.com' },
          { text: '.' }
        ),
      ],
    },
    {
      heading: '10. Children',
      blocks: [
        p({
          text: 'The Platform is not intended for users under 18. We do not knowingly collect personal data from children. If you believe we have collected data from a child, please contact us and we will take steps to delete it.',
        }),
      ],
    },
    {
      heading: '11. International Transfers',
      blocks: [
        p({
          text: 'Your data may be processed in Nigeria and in countries where our service providers operate. We ensure appropriate safeguards (e.g. contracts, adequacy decisions where applicable) are in place for such transfers as required by law.',
        }),
      ],
    },
    {
      heading: '12. Changes to This Policy',
      blocks: [
        p({
          text: 'We may update this Privacy Policy from time to time. We will post the updated policy on this page and update the "Last updated" date. For material changes, we may notify you by email or through the Platform. Continued use after changes constitutes acceptance of the updated policy.',
        }),
      ],
    },
    {
      heading: '13. Contact Us',
      blocks: [
        p(
          {
            text: 'For questions about this Privacy Policy or our data practices, please contact us at ',
          },
          { text: 'contact@digitproperties.com', route: 'mailto:contact@digitproperties.com' },
          { text: ' or via our ' },
          { text: 'Contact', route: '/support' },
          { text: ' page.' }
        ),
      ],
    },
  ],
};
