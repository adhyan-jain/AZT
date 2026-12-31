// The machine-readable permission catalog. Deny by default: anything not here
// is refused.
export const PERMISSIONS = {
  "content.read": ["Read published content and permitted downloads", "प्रकाशित सामग्री पढ़ना और अनुमत डाउनलोड"],
  "form.submit": ["Submit public forms", "सार्वजनिक फ़ॉर्म भेजना"],
  "receipt.read.own": ["View own private receipt", "अपनी निजी रसीद देखना"],
  "preference.manage.own": ["Manage own preferences", "अपनी पसंद बदलना"],
  "draft.create": ["Create assigned drafts and submissions", "सौंपे गए ड्राफ़्ट बनाना"],
  "draft.edit": ["Edit drafts", "ड्राफ़्ट संपादित करना"],
  "draft.submit": ["Submit drafts for review", "ड्राफ़्ट समीक्षा के लिए भेजना"],
  "media.upload": ["Upload files and images", "फ़ाइलें और चित्र अपलोड करना"],
  "revision.view": ["View unpublished revisions", "अप्रकाशित संस्करण देखना"],
  "revision.annotate": ["Annotate and suggest", "टिप्पणी और सुझाव देना"],
  "article.assign": ["Assign articles", "लेख सौंपना"],
  "article.classify": ["Classify articles", "लेखों का वर्गीकरण"],
  "article.verify": ["Verify articles", "लेख सत्यापित करना"],
  "suggestion.resolve": ["Resolve suggestions", "सुझावों का निपटारा"],
  "approval.request": ["Request approval", "स्वीकृति माँगना"],
  "event.manage": ["Manage events and entries", "कार्यक्रम और पंजीकरण सँभालना"],
  "edition.manage": ["Manage editions", "अंक प्रबंधन"],
  "file.manage": ["Manage edition files", "अंक की फ़ाइलों का प्रबंधन"],
  "extraction.run": ["Run text extraction", "पाठ निष्कर्षण चलाना"],
  "proof.work": ["Proofing", "प्रूफ़ जाँच"],
  "draft.prepare": ["Prepare drafts from extraction", "निष्कर्षण से ड्राफ़्ट तैयार करना"],
  "approval.grant": ["Approve", "स्वीकृति देना"],
  "publication.schedule": ["Schedule publication", "प्रकाशन का समय तय करना"],
  "publication.publish": ["Publish", "प्रकाशित करना"],
  "publication.correct": ["Publish corrections", "सुधार प्रकाशित करना"],
  "publication.withdraw": ["Withdraw publication", "प्रकाशन वापस लेना"],
  "submission.manage": ["Handle reader submissions", "पाठकों के संदेश सँभालना"],
  "lead.manage": ["Manage leads", "लीड प्रबंधन"],
  "client.manage": ["Manage clients", "ग्राहक प्रबंधन"],
  "campaign.manage": ["Manage campaigns", "अभियान प्रबंधन"],
  "sales.report.read": ["View sales reports", "बिक्री रिपोर्ट देखना"],
  "analytics.aggregate.read": ["View aggregated reports", "समेकित रिपोर्ट देखना"],
  "user.manage": ["Manage users", "उपयोगकर्ता प्रबंधन"],
  "role.manage": ["Manage roles", "भूमिका प्रबंधन"],
  "settings.manage": ["Manage settings", "सेटिंग प्रबंधन"],
  "audit.read": ["Read the audit log", "ऑडिट लॉग पढ़ना"],
  "override.apply": ["Apply overrides", "अपवाद लागू करना"],
  "ocr.run": ["Run OCR", "OCR चलाना"],
  "draft.propose": ["Propose drafts (automated)", "स्वचालित ड्राफ़्ट सुझाना"],
  "schedule.execute": ["Execute an authorized schedule", "स्वीकृत समय-सारणी चलाना"],
  "preview.generate": ["Generate previews", "पूर्वावलोकन बनाना"],
  "search.index": ["Update search index", "खोज सूची अद्यतन करना"],
  "cache.update": ["Update caches", "कैश अद्यतन करना"],
} as const satisfies Record<string, readonly [en: string, hi: string]>;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const isPermission = (value: string): value is Permission => Object.prototype.hasOwnProperty.call(PERMISSIONS, value);
