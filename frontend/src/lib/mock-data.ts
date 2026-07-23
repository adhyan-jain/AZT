import { Edition, Article, Region, Community, Category } from "@/types";

export const mockRegions: Region[] = [
  { id: "1", name: "North Delhi", slug: "north-delhi" },
  { id: "2", name: "East Delhi", slug: "east-delhi" },
  { id: "3", name: "South Delhi", slug: "south-delhi" },
  { id: "4", name: "West Delhi", slug: "west-delhi" },
  { id: "5", name: "Central Delhi", slug: "central-delhi" },
  { id: "6", name: "NCR", slug: "ncr" },
  { id: "7", name: "National", slug: "national" },
];

export const mockCommunities: Community[] = [
  { id: "1", name: "Jain Community", slug: "jain-community" },
  { id: "2", name: "Agarwal Community", slug: "agarwal-community" },
  { id: "3", name: "Vaishya Community", slug: "vaishya-community" },
  { id: "4", name: "Sanatan Community", slug: "sanatan-community" },
  { id: "5", name: "Sikh Community", slug: "sikh-community" },
];

export const mockCategories: Category[] = [
  { id: "1", name: "Religious & Patriotic", slug: "religious-and-patriotic" },
  { id: "2", name: "Festivals", slug: "festivals" },
  { id: "3", name: "Political", slug: "political" },
  { id: "4", name: "Jain Mandir", slug: "jain-mandir" },
  { id: "5", name: "Jain Krantikari", slug: "jain-krantikari" },
  { id: "6", name: "Sanatan Krantikari", slug: "sanatan-krantikari" },
  { id: "7", name: "Yoga", slug: "yog" },
  { id: "8", name: "Janmashtami", slug: "janmashtami" },
  { id: "9", name: "Tourist Places", slug: "tourist-places" },
  { id: "10", name: "Bharat Mandapam Programs", slug: "bharat-mandapam-programs" },
];

const findCategory = (slug: string): Category =>
  mockCategories.find((category) => category.slug === slug)!;

export const mockEditions: Edition[] = [
  {
    id: "1",
    title: "13 मई – 12 जून 2026",
    slug: "may-jun-2026",
    startDate: "2026-05-13",
    endDate: "2026-06-12",
    pdfUrl: "/uploads/pdfs/edition-may-2026.pdf",
    coverImage: "/images/cover-may-2026.jpg",
    description:
      "मई-जून 2026 संस्करण में विशेष: राजस्थान विधानसभा सत्र, ग्रीष्मकालीन विशेषांक",
    createdAt: "2026-05-13T00:00:00Z",
  },
  {
    id: "2",
    title: "13 अप्रैल – 12 मई 2026",
    slug: "apr-may-2026",
    startDate: "2026-04-13",
    endDate: "2026-05-12",
    pdfUrl: "/uploads/pdfs/edition-apr-2026.pdf",
    coverImage: "/images/cover-apr-2026.jpg",
    description:
      "अप्रैल-मई 2026 संस्करण में विशेष: होली विशेषांक, ग्राम पंचायत चुनाव",
    createdAt: "2026-04-13T00:00:00Z",
  },
  {
    id: "3",
    title: "13 मार्च – 12 अप्रैल 2026",
    slug: "mar-apr-2026",
    startDate: "2026-03-13",
    endDate: "2026-04-12",
    pdfUrl: "/uploads/pdfs/edition-mar-2026.pdf",
    coverImage: "/images/cover-mar-2026.jpg",
    description:
      "मार्च-अप्रैल 2026 संस्करण में विशेष: बजट विश्लेषण, शिक्षा विशेषांक",
    createdAt: "2026-03-13T00:00:00Z",
  },
  {
    id: "4",
    title: "13 फरवरी – 12 मार्च 2026",
    slug: "feb-mar-2026",
    startDate: "2026-02-13",
    endDate: "2026-03-12",
    pdfUrl: "/uploads/pdfs/edition-feb-2026.pdf",
    coverImage: "/images/cover-feb-2026.jpg",
    description: "फरवरी-मार्च 2026 संस्करण",
    createdAt: "2026-02-13T00:00:00Z",
  },
  {
    id: "5",
    title: "13 जनवरी – 12 फरवरी 2026",
    slug: "jan-feb-2026",
    startDate: "2026-01-13",
    endDate: "2026-02-12",
    pdfUrl: "/uploads/pdfs/edition-jan-2026.pdf",
    coverImage: "/images/cover-jan-2026.jpg",
    description: "जनवरी-फरवरी 2026 संस्करण में विशेष: गणतंत्र दिवस विशेषांक",
    createdAt: "2026-01-13T00:00:00Z",
  },
];

export const mockArticles: Article[] = [
  {
    id: "1",
    title: "दिल्ली विधानसभा की तैयारी, NCR में विकास योजनाओं पर जोर",
    slug: "rajasthan-vidhansabha-budget-session-2026",
    excerpt:
      "दिल्ली-एनसीआर में शहरी ढांचे, कनेक्टिविटी और पानी-बिजली जैसे मुद्दों पर चर्चा तेज है।",
    content: `<p>दिल्ली-एनसीआर में शहरी ढांचे, कनेक्टिविटी और स्थानीय सुविधाओं पर लगातार चर्चा चल रही है।</p>
  <p>पार्किंग, पानी, सार्वजनिक परिवहन और health infrastructure को लेकर नए प्रस्ताव सामने आए हैं।</p>
<h2>प्रमुख घोषणाएं</h2>
<ul>
  <li>स्थानीय बाजारों के लिए redevelopment plan</li>
  <li>नई community clinics</li>
  <li>मेट्रो-फीडर connectivity</li>
  <li>युवाओं के लिए skilling programs</li>
</ul>
  <p>स्थानीय प्रतिनिधियों ने कहा कि इन योजनाओं से रोजमर्रा की ज़िंदगी पर सीधा असर पड़ेगा।</p>`,
    featuredImage: "/images/article-budget.jpg",
    pdfPageNumber: 1,
    isPublished: true,
    isHighlighted: true,
    createdAt: "2026-05-15T10:00:00Z",
    updatedAt: "2026-05-15T10:00:00Z",
    editionId: "1",
    score: 85,
    author: "संपादक मंडल",
    edition: {
      id: "1",
      title: "13 मई – 12 जून 2026",
      slug: "may-jun-2026",
      startDate: "2026-05-13",
      endDate: "2026-06-12",
      pdfUrl: "/uploads/pdfs/edition-may-2026.pdf",
      coverImage: "/images/cover-may-2026.jpg",
      description: "",
      createdAt: "2026-05-13T00:00:00Z",
    },
    regions: [mockRegions[5]],
    communities: [],
    categories: [findCategory("political")],
  },
  {
    id: "2",
    title: "नोएडा में भीषण गर्मी, तापमान 48 डिग्री पार",
    slug: "jodhpur-heat-wave-2026",
    excerpt:
      "नोएडा में इस वर्ष रिकॉर्ड तोड़ गर्मी पड़ रही है। तापमान 48 डिग्री सेल्सियस को पार कर गया है। प्रशासन ने अलर्ट जारी किया।",
    content: `<p>नोएडा में इस वर्ष भीषण गर्मी का कहर जारी है। तापमान 48 डिग्री सेल्सियस को पार कर गया है।</p>
<p>मौसम विभाग ने आने वाले दिनों में और अधिक गर्मी की चेतावनी दी है। प्रशासन ने लोगों से घरों में रहने की अपील की है।</p>`,
    featuredImage: "/images/article-heat.jpg",
    pdfPageNumber: 3,
    isPublished: true,
    isHighlighted: false,
    createdAt: "2026-05-16T08:00:00Z",
    updatedAt: "2026-05-16T08:00:00Z",
    editionId: "1",
    score: 60,
    author: "राजेश शर्मा",
    edition: {
      id: "1",
      title: "13 मई – 12 जून 2026",
      slug: "may-jun-2026",
      startDate: "2026-05-13",
      endDate: "2026-06-12",
      pdfUrl: "/uploads/pdfs/edition-may-2026.pdf",
      coverImage: "/images/cover-may-2026.jpg",
      description: "",
      createdAt: "2026-05-13T00:00:00Z",
    },
    regions: [mockRegions[5]],
    communities: [],
    categories: [findCategory("tourist-places")],
  },
  {
    id: "3",
    title:
      "गुरुग्राम में वर्किंग कल्चर का नया ट्रेंड, co-working spaces की मांग बढ़ी",
    slug: "udaipur-tourism-record-2026",
    excerpt:
      "गुरुग्राम में इस साल hybrid working और छोट़े business desks का चलन तेजी से बढ़ा है।",
    content: `<p>गुरुग्राम में offices, cafes और co-working spaces के आसपास नई local economy बन रही है।</p>
<p>छोटे teams, independent creators और consultants के लिए यह शहर अब एक अलग कामकाजी पहचान बना रहा है।</p>`,
    featuredImage: "/images/article-tourism.jpg",
    pdfPageNumber: 5,
    isPublished: true,
    isHighlighted: true,
    createdAt: "2026-05-14T12:00:00Z",
    updatedAt: "2026-05-14T12:00:00Z",
    editionId: "1",
    score: 90,
    author: "पूजा चौधरी",
    edition: {
      id: "1",
      title: "13 मई – 12 जून 2026",
      slug: "may-jun-2026",
      startDate: "2026-05-13",
      endDate: "2026-06-12",
      pdfUrl: "/uploads/pdfs/edition-may-2026.pdf",
      coverImage: "/images/cover-may-2026.jpg",
      description: "",
      createdAt: "2026-05-13T00:00:00Z",
    },
    regions: [mockRegions[5]],
    communities: [],
  },
  {
    id: "4",
    title: "जैन समुदाय के आयोजन में मंदिर समिति ने की नई व्यवस्थाएं",
    slug: "ajmer-urs-mela-preparations-2026",
    excerpt:
      "दिल्ली NCR के जैन समुदाय के धार्मिक आयोजन को लेकर नई व्यवस्थाएं की गई हैं।",
    content: `<p>दिल्ली NCR के जैन समुदाय के वार्षिक आयोजन को लेकर समितियों ने नई व्यवस्थाएं शुरू की हैं।</p>
<p>सुरक्षा, पार्किंग और भोजन व्यवस्था पर इस बार खास ध्यान दिया गया है।</p>`,
    featuredImage: "/images/article-urs.jpg",
    pdfPageNumber: 7,
    isPublished: true,
    isHighlighted: false,
    createdAt: "2026-05-17T09:00:00Z",
    updatedAt: "2026-05-17T09:00:00Z",
    editionId: "1",
    score: 75,
    author: "अब्दुल रहमान",
    edition: {
      id: "1",
      title: "13 मई – 12 जून 2026",
      slug: "may-jun-2026",
      startDate: "2026-05-13",
      endDate: "2026-06-12",
      pdfUrl: "/uploads/pdfs/edition-may-2026.pdf",
      coverImage: "/images/cover-may-2026.jpg",
      description: "",
      createdAt: "2026-05-13T00:00:00Z",
    },
    regions: [mockRegions[5]],
    communities: [mockCommunities[0]],
    categories: [findCategory("jain-mandir")],
  },
  {
    id: "5",
    title: "रोहिणी में कोचिंग हब: इस साल 2 लाख छात्रों ने लिया प्रवेश",
    slug: "kota-coaching-hub-2026",
    excerpt:
      "रोहिणी में इस वर्ष 2 लाख से अधिक छात्रों ने कोचिंग संस्थानों में प्रवेश लिया है।",
    content: `<p>रोहिणी में coaching institutes, libraries और student housing के आसपास activity तेज़ हुई है।</p>
<p>इससे क्षेत्रीय economy और local service businesses को भी लाभ मिल रहा है।</p>`,
    featuredImage: "/images/article-kota.jpg",
    pdfPageNumber: 9,
    isPublished: true,
    isHighlighted: false,
    createdAt: "2026-05-18T06:00:00Z",
    updatedAt: "2026-05-18T06:00:00Z",
    editionId: "1",
    score: 70,
    author: "नीरज मीणा",
    edition: {
      id: "1",
      title: "13 मई – 12 जून 2026",
      slug: "may-jun-2026",
      startDate: "2026-05-13",
      endDate: "2026-06-12",
      pdfUrl: "/uploads/pdfs/edition-may-2026.pdf",
      coverImage: "/images/cover-may-2026.jpg",
      description: "",
      createdAt: "2026-05-13T00:00:00Z",
    },
    regions: [mockRegions[0]],
    communities: [],
  },
  {
    id: "6",
    title: "द्वारका में होली का उत्सव, society parks में रौनक",
    slug: "holi-dwarka-celebration-2026",
    excerpt:
      "द्वारका में होली का त्योहार बड़ी धूमधाम से मनाया गया। society parks और local clubs में रौनक रही।",
    content: `<p>द्वारका में होली का त्योहार इस बार community-driven अंदाज़ में मनाया गया।</p>
<p>Society parks, RWAs और local clubs ने मिलकर multiple family events किए।</p>`,
    featuredImage: "/images/article-holi.jpg",
    pdfPageNumber: 2,
    isPublished: true,
    isHighlighted: false,
    createdAt: "2026-04-15T10:00:00Z",
    updatedAt: "2026-04-15T10:00:00Z",
    editionId: "2",
    score: 65,
    author: "साक्षी वर्मा",
    edition: {
      id: "2",
      title: "13 अप्रैल – 12 मई 2026",
      slug: "apr-may-2026",
      startDate: "2026-04-13",
      endDate: "2026-05-12",
      pdfUrl: "/uploads/pdfs/edition-apr-2026.pdf",
      coverImage: "/images/cover-apr-2026.jpg",
      description: "",
      createdAt: "2026-04-13T00:00:00Z",
    },
    regions: [mockRegions[3]],
    communities: [],
    categories: [findCategory("festivals")],
  },
];
